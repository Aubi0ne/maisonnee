// Canaries (ADR 0014) : du code volontairement fautif, écrit dans un dossier temporaire avec les
// vraies configurations du repo, prouve que chaque garde-fou mord encore. Si une règle est assouplie
// par erreur, ou cesse de s'appliquer, son canary échoue. Un arbre correct sert de témoin : il ne doit
// déclencher aucune règle (sinon les garde-fous bloquent du code légitime).
import { expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { findAdrViolations } from "../lib/adr";

const REPO = resolve(import.meta.dir, "../..");

// Les canaries lancent les vrais outils : sur une machine chargée, les 5 s par défaut de Bun ne
// suffisent pas à dependency-cruiser. Le délai borne un blocage, il ne mesure pas une performance.
const TOOL_TIMEOUT_MS = 30_000;

type Tree = Readonly<Record<string, string>>;

function writeTree(root: string, tree: Tree) {
  for (const [path, content] of Object.entries(tree)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

/** Dossier temporaire qui imite le repo : configurations copiées, node_modules partagé. */
function sandbox(tree: Tree): { root: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), "maisonnee-canary-"));
  for (const file of [
    ".dependency-cruiser.cjs",
    ".oxlintrc.json",
    "package.json",
    "tsconfig.json",
  ]) {
    cpSync(join(REPO, file), join(root, file));
  }
  symlinkSync(join(REPO, "node_modules"), join(root, "node_modules"));
  writeTree(root, tree);
  return { root, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

async function output(cmd: readonly string[], cwd: string): Promise<string> {
  const proc = Bun.spawn([...cmd], { cwd, stdout: "pipe", stderr: "pipe" });
  const [out] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
  return out;
}

type Violation = { readonly rule: string; readonly from: string };

async function seamViolations(tree: Tree): Promise<Violation[]> {
  const { root, cleanup } = sandbox(tree);
  try {
    const json = await output(
      [
        join(REPO, "node_modules/.bin/depcruise"),
        "src",
        "scripts",
        "--config",
        ".dependency-cruiser.cjs",
        "--output-type",
        "json",
      ],
      root,
    );
    const result: { summary: { violations: { rule: { name: string }; from: string }[] } } =
      JSON.parse(json);
    return result.summary.violations.map((v) => ({ rule: v.rule.name, from: v.from }));
  } finally {
    cleanup();
  }
}

async function lintViolations(tree: Tree): Promise<Violation[]> {
  const { root, cleanup } = sandbox(tree);
  try {
    const json = await output([join(REPO, "node_modules/.bin/oxlint"), "-f", "json", "src"], root);
    const result: { diagnostics: { code: string; filename: string }[] } = JSON.parse(json);
    return result.diagnostics.map((d) => ({ rule: d.code, from: d.filename }));
  } finally {
    cleanup();
  }
}

// Un module complet et correct (pur, serveur, web, tests) branché sur l'app : aucune règle ne doit
// le refuser.
const CORRECT: Tree = {
  "src/modules/storage/server.ts": `import { openDb } from "./lib/server/db";\nexport const openStorage = (p: string) => openDb(p);\n`,
  "src/modules/storage/lib/server/db.ts": `import { Database } from "bun:sqlite";\nimport { sql } from "drizzle-orm";\nexport const openDb = (p: string) => ({ db: new Database(p), sql });\n`,
  "src/modules/clock/index.ts": `export const systemClock = () => Temporal.Now.instant();\n`,
  "src/modules/tasks/index.ts": `import { z } from "zod";\nimport { isDue } from "./lib/rules";\nexport const TaskInput = z.object({ title: z.string() });\nexport { isDue };\n`,
  "src/modules/tasks/lib/rules.ts": `export const isDue = (day: number, today: number) => day <= today;\n`,
  "src/modules/tasks/server.ts": `import { taskRoutes } from "./lib/server/routes";\nexport { taskRoutes };\n`,
  "src/modules/tasks/lib/server/routes.ts": `import { Hono } from "hono";\nimport { openStorage } from "../../../storage/server";\nimport { isDue } from "../../index";\nexport const taskRoutes = () => new Hono().get("/", (c) => c.json({ due: isDue(1, 2), s: typeof openStorage }));\n`,
  "src/modules/tasks/web.tsx": `import { TaskRow } from "./lib/web/task-row";\nexport { TaskRow };\n`,
  "src/modules/tasks/lib/web/task-row.tsx": `import { Button } from "../../../../web/components/ui/button";\nimport { isDue } from "../../index";\nexport const TaskRow = () => <Button label={String(isDue(1, 2))} />;\n`,
  "src/modules/tasks/tests/rules.test.ts": `import { expect, test } from "bun:test";\nimport { isDue } from "../index";\nimport { createTestApp } from "../../../testing";\ntest("due", () => { expect(isDue(1, 2)).toBe(true); expect(createTestApp).toBeDefined(); });\n`,
  "src/web/components/ui/button.tsx": `export const Button = ({ label }: { readonly label: string }) => <button type="button">{label}</button>;\n`,
  "src/web/lib/api.ts": `import { hc } from "hono/client";\nimport type { AppType } from "../../server/app";\nexport const api = hc<AppType>("/");\n`,
  "src/server/app.ts": `import { Hono } from "hono";\nimport { taskRoutes } from "../modules/tasks/server";\nexport const createApp = () => new Hono().route("/tasks", taskRoutes());\nexport type AppType = ReturnType<typeof createApp>;\n`,
  "src/server/main.ts": `import { createApp } from "./app";\nexport const port = process.env["PORT"];\nexport const app = createApp();\n`,
  "src/testing/index.ts": `import { createApp } from "../server/app";\nexport const createTestApp = () => createApp();\n`,
  "scripts/tool.ts": `export const tool = 1;\n`,
};

test(
  "témoin : un module correct ne déclenche aucune règle de seam ni de lint",
  async () => {
    expect(await seamViolations(CORRECT)).toEqual([]);
    expect(await lintViolations(CORRECT)).toEqual([]);
  },
  TOOL_TIMEOUT_MS,
);

const SEAM_CANARIES: readonly (readonly [rule: string, file: string, content: string])[] = [
  ["src-layout", "src/domain/rules.ts", `import { z } from "zod";\nexport const s = z.string();\n`],
  [
    "web-layout",
    "src/web/features/today/TodayScreen.tsx",
    `import { Button } from "../../components/ui/button";\nexport const TodayScreen = () => <Button label="x" />;\n`,
  ],
  [
    "server-layout",
    "src/server/routes/tasks.ts",
    `import { Hono } from "hono";\nexport const tasks = new Hono();\n`,
  ],
  [
    "tests-in-tests-folders",
    "src/modules/tasks/rules.test.ts",
    `import { test } from "bun:test";\ntest("x", () => {});\n`,
  ],
  [
    "no-circular",
    "src/modules/loop/index.ts",
    `import { b } from "./lib/b";\nexport const a = () => b;\n`,
  ],
  [
    "no-circular",
    "src/modules/loop/lib/b.ts",
    `import { a } from "../index";\nexport const b = () => a;\n`,
  ],
  [
    "entry-points-only-across-modules",
    "src/modules/other/index.ts",
    `import { isDue } from "../tasks/lib/rules";\nexport const o = isDue;\n`,
  ],
  [
    "entry-points-only-from-outside",
    "src/server/deep.ts",
    `import { isDue } from "../modules/tasks/lib/rules";\nexport const d = isDue;\n`,
  ],
  [
    "tests-through-entry-points",
    "src/modules/tasks/tests/deep.test.ts",
    `import { test } from "bun:test";\nimport { isDue } from "../lib/rules";\ntest("x", () => void isDue);\n`,
  ],
  [
    "tests-folder-is-private",
    "src/modules/other/tests/x.test.ts",
    `import { test } from "bun:test";\nimport "../../tasks/tests/rules.test";\ntest("x", () => {});\n`,
  ],
  [
    "tests-folder-is-private-from-code",
    "src/modules/other/server.ts",
    `import { f } from "./tests/fixture";\nexport const s = f;\n`,
  ],
  [
    "testing-only-from-tests",
    "src/server/uses-testing.ts",
    `import { createTestApp } from "../testing";\nexport const t = createTestApp;\n`,
  ],
  [
    "app-never-imports-tooling",
    "src/server/uses-tool.ts",
    `import { tool } from "../../scripts/tool";\nexport const t = tool;\n`,
  ],
  [
    "pure-never-imports-server-or-web",
    "src/modules/pure/index.ts",
    `import { taskRoutes } from "../tasks/server";\nexport const p = taskRoutes;\n`,
  ],
  [
    "pure-has-no-io",
    "src/modules/pure/lib/http.ts",
    `import { Hono } from "hono";\nexport const h = Hono;\n`,
  ],
  [
    "pure-has-no-builtins",
    "src/modules/pure/lib/fs.ts",
    `import { readFileSync } from "node:fs";\nexport const r = readFileSync;\n`,
  ],
  [
    "web-never-imports-server",
    "src/web/screen.tsx",
    `import { createApp } from "../server/app";\nexport const s = createApp;\n`,
  ],
  [
    "web-has-no-builtins",
    "src/web/fs.ts",
    `import { readFileSync } from "node:fs";\nexport const r = readFileSync;\n`,
  ],
  [
    "server-never-imports-web",
    "src/server/render.tsx",
    `import { TaskRow } from "../modules/tasks/web";\nexport const r = TaskRow;\n`,
  ],
  [
    "sqlite-only-in-storage",
    "src/modules/tasks/lib/server/sql.ts",
    `import { sql } from "drizzle-orm";\nexport const q = sql;\n`,
  ],
  [
    "rpc-client-only-in-api",
    "src/web/client.ts",
    `import { hc } from "hono/client";\nexport const c = hc;\n`,
  ],
  [
    "ui-libs-only-in-design-system",
    "src/modules/tasks/lib/web/anim.tsx",
    `import { m } from "motion/react";\nexport const a = m;\n`,
  ],
  [
    "not-to-unresolvable",
    "src/server/typo.ts",
    `import { x } from "./nexiste-pas";\nexport const t = x;\n`,
  ],
  [
    "no-non-package-json",
    "src/server/undeclared.ts",
    `import { parse } from "acorn";\nexport const p = parse;\n`,
  ],
];

// Tous les canaries dans un seul arbre : un passage de chaque outil, puis une assertion par règle.
// Un fichier fautif par canary ; le cycle est le seul à en demander deux.
const once = <T>(f: () => Promise<T>) => {
  let value: Promise<T> | undefined;
  return () => (value ??= f());
};

const seamRun = once(() =>
  seamViolations({
    ...CORRECT,
    "src/modules/other/tests/fixture.ts": "export const f = 1;\n",
    ...Object.fromEntries(SEAM_CANARIES.map(([, file, content]) => [file, content])),
  }),
);

test.each(SEAM_CANARIES)(
  "seam %s mord (%s)",
  async (rule, file) => {
    const violations = await seamRun();
    const fromThisCanary = violations.filter(
      (v) =>
        v.rule === rule &&
        (v.from === file || (rule === "no-circular" && v.from.startsWith("src/modules/loop/"))),
    );

    expect(fromThisCanary).not.toEqual([]);
  },
  TOOL_TIMEOUT_MS,
);

const LINT_CANARIES: readonly (readonly [rule: string, file: string, content: string])[] = [
  ["node(no-process-env)", "src/server/env.ts", `export const p = process.env["PORT"];\n`],
  [
    "eslint(no-restricted-globals)",
    "src/modules/tasks/lib/date.ts",
    `export const now = () => new Date();\n`,
  ],
  [
    "eslint(no-restricted-properties)",
    "src/server/now.ts",
    `export const now = () => Temporal.Now.instant();\n`,
  ],
  [
    "eslint(no-restricted-properties)",
    "src/server/custom-schema.ts",
    `import { z } from "zod";\nexport const s = z.custom();\n`,
  ],
  ["import(no-default-export)", "src/server/default.ts", `export default 1;\n`],
  ["typescript(no-explicit-any)", "src/server/any.ts", `export const f = (x: any) => x;\n`],
  [
    "typescript(no-non-null-assertion)",
    "src/server/bang.ts",
    `export const f = (x?: string) => x!;\n`,
  ],
  [
    "eslint(no-restricted-imports)",
    "src/server/tests/hooks.test.ts",
    `import { beforeEach, test } from "bun:test";\nbeforeEach(() => {});\ntest("x", () => {});\n`,
  ],
  ["jsx-a11y(alt-text)", "src/web/image.tsx", `export const image = <img src="/logo.png" />;\n`],
];

const lintRun = once(() =>
  lintViolations({
    ...CORRECT,
    ...Object.fromEntries(LINT_CANARIES.map(([, file, content]) => [file, content])),
  }),
);

test.each(LINT_CANARIES)(
  "lint %s mord (%s)",
  async (rule, file) => {
    const violations = await lintRun();

    expect(violations).toContainEqual({ rule, from: file });
  },
  TOOL_TIMEOUT_MS,
);

/** Petit dépôt git avec une ADR commitée, pour exercer le contrôle append-only. */
async function adrRepo(change: (path: string) => void) {
  const root = mkdtempSync(join(tmpdir(), "maisonnee-canary-adr-"));
  const git = (...args: string[]) =>
    Bun.spawnSync(["git", "-c", "user.name=canary", "-c", "user.email=canary@invalid", ...args], {
      cwd: root,
    });
  const adr = join(root, "docs/adr/0001-choix.md");
  writeTree(root, { "docs/adr/0001-choix.md": "# Choix\n\nOn fait X.\n\nStatus: accepted\n" });
  git("init", "-q");
  git("add", ".");
  git("commit", "-qm", "adr");
  change(adr);
  git("add", "-A");
  try {
    return await findAdrViolations(["--cached"], root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("ADR append-only : modifier le corps d'une ADR est refusé", async () => {
  const violations = await adrRepo((adr) =>
    writeFileSync(adr, "# Choix\n\nOn fait Y.\n\nStatus: accepted\n"),
  );

  expect(violations).toEqual([
    { file: "docs/adr/0001-choix.md", reason: "modifiée au-delà de sa ligne Status:" },
  ]);
});

test("ADR append-only : supprimer une ADR est refusé", async () => {
  const violations = await adrRepo((adr) => rmSync(adr));

  expect(violations).toEqual([{ file: "docs/adr/0001-choix.md", reason: "supprimée" }]);
});

test("ADR append-only : changer seulement la ligne Status: est permis", async () => {
  const violations = await adrRepo((adr) =>
    writeFileSync(adr, "# Choix\n\nOn fait X.\n\nStatus: superseded by ADR 0002\n"),
  );

  expect(violations).toEqual([]);
});
