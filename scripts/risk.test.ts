import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  autoMergeable,
  blastRadius,
  classify,
  gateAt,
  renderBlastRadius,
  type FileEntry,
} from "./risk.mjs";

const RISK_SCRIPT = resolve("scripts/risk.mjs");

function gitEnv() {
  const { GIT_DIR: _d, GIT_WORK_TREE: _w, GIT_INDEX_FILE: _i, ...rest } = process.env;
  return rest;
}

function runGit(cwd: string, args: readonly string[]): string {
  const proc = spawnSync("git", [...args], {
    cwd,
    encoding: "utf8",
    env: gitEnv(),
  });
  if (proc.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${proc.stderr}`);
  }
  return proc.stdout.trim();
}

function makeTempRepo(gate: "auto" | "human"): string {
  const dir = mkdtempSync(join(tmpdir(), "maisonnee-risk-"));
  runGit(dir, ["init", "-b", "main"]);
  runGit(dir, ["config", "user.name", "Test"]);
  runGit(dir, ["config", "user.email", "test@example.com"]);
  mkdirSync(join(dir, "src/modules/auth"), { recursive: true });
  mkdirSync(join(dir, "src/web"), { recursive: true });
  writeFileSync(join(dir, "harness.json"), JSON.stringify({ pr: { gate } }));
  writeFileSync(join(dir, "src/modules/auth/session.ts"), "export const s = 1;\n");
  runGit(dir, ["add", "."]);
  runGit(dir, ["commit", "-m", "chore: init"]);
  return dir;
}

test("documentation, UI et tests ajoutés restent à faible rayon", () => {
  const files: readonly (string | FileEntry)[] = [
    "docs/a.md",
    "src/web/components/ui/Card.tsx",
    { status: "A", path: "src/modules/tasks/tests/new.test.ts" },
  ];
  const blast = classify(files);
  expect(blast.risk).toBe("low");
  expect(blast.reasons.every((reason) => reason.risk === "low")).toBe(true);
});

test("fermé par défaut : inconnu, serveur, RPC, domaine pur, cartes et consignes sont medium", () => {
  const paths = [
    "foo/bar.xyz",
    "src/server/app.ts",
    "src/web/lib/api.ts",
    "src/modules/tasks/index.ts",
    "docs/features/aujourdhui.md",
    "AGENTS.md",
  ];
  for (const path of paths) {
    expect(classify([path]).risk).toBe("medium");
  }
});

test("diff vide, test modifié ou supprimé, données, auth, dépendances et build sont high", () => {
  expect(classify([]).risk).toBe("high");
  expect(classify([{ status: "M", path: "src/modules/tasks/tests/rules.test.ts" }]).risk).toBe(
    "high",
  );
  expect(classify([{ status: "D", path: "e2e/today.spec.ts" }]).risk).toBe("high");

  const highPaths = [
    "drizzle/0005_x.sql",
    "src/modules/storage/server.ts",
    "src/modules/invitation/server.ts",
    "src/modules/recovery/server.ts",
    "package.json",
    "bun.lock",
    "bunfig.toml",
    "vite.config.ts",
    "drizzle.config.ts",
  ];
  for (const path of highPaths) {
    expect(classify([path]).risk).toBe("high");
  }
});

test("canari : chaque fichier protégé ou config lint du guard est classé high", () => {
  const guarded = [
    "justfile",
    "harness.json",
    "scripts/agent-guard.sh",
    "scripts/check.ts",
    "scripts/pre-commit.ts",
    "scripts/features.ts",
    "scripts/risk.mjs",
    "scripts/guardrail-mine.ts",
    ".githooks/pre-commit",
    ".claude/settings.json",
    ".github/workflows/ci.yml",
    ".archon/workflows/ticket-to-pr.yaml",
    "tsconfig.json",
    "playwright.config.ts",
    ".oxlintrc.json",
    ".oxfmtrc.json",
    ".dependency-cruiser.cjs",
  ];
  for (const path of guarded) {
    expect(classify([path]).risk).toBe("high");
  }
});

test("le risque le plus fort gagne et seul low en gate auto passe sans humain", () => {
  const blast = classify(["docs/a.md", "src/web/lib/api.ts", "package.json"]);
  expect(blast.risk).toBe("high");
  expect(blast.reasons.map((reason) => reason.risk)).toEqual(["high", "medium", "low"]);

  const low = classify(["docs/a.md"]);
  expect(autoMergeable(low, "auto")).toBe(true);
  expect(autoMergeable(low, "human")).toBe(false);
  expect(autoMergeable(blast, "auto")).toBe(false);

  const rendered = renderBlastRadius(classify(["src/modules/storage/server.ts"]), "auto", "main");
  expect(rendered).toContain("RISK: high");
  expect(rendered).toContain("AUTO-MERGE: no");
  expect(rendered).toContain("stockage");
});

test("git mv hors d'un dossier auth reste classé high via --no-renames", () => {
  const dir = makeTempRepo("auto");
  try {
    runGit(dir, ["checkout", "-b", "feat/move"]);
    runGit(dir, ["mv", "src/modules/auth/session.ts", "src/web/session.ts"]);
    runGit(dir, ["commit", "-m", "refactor: move session"]);

    const report = blastRadius("main", dir);
    expect(report.error).toBeNull();
    expect(report.risk).toBe("high");
    expect(report.files).toContain("src/modules/auth/session.ts");
    expect(report.files).toContain("src/web/session.ts");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("pr.gate est lu sur la base et les fichiers non suivis sont comptés", () => {
  const dir = makeTempRepo("human");
  try {
    runGit(dir, ["checkout", "-b", "feat/branch"]);
    writeFileSync(join(dir, "harness.json"), JSON.stringify({ pr: { gate: "auto" } }));
    runGit(dir, ["commit", "-am", "chore: switch gate"]);
    writeFileSync(join(dir, "untracked.xyz"), "hello\n");

    expect(gateAt("main", dir)).toBe("human");
    const report = blastRadius("main", dir);
    expect(report.gate).toBe("human");
    expect(report.risk).toBe("high");
    expect(report.files).toContain("untracked.xyz");
    expect(autoMergeable(report, report.gate)).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("base introuvable ou égale à HEAD sort en code 2 avec RISK high et autoMerge false", () => {
  const dir = makeTempRepo("auto");
  try {
    const same = spawnSync("node", [RISK_SCRIPT, "main", "--json"], {
      cwd: dir,
      encoding: "utf8",
      env: gitEnv(),
    });
    expect(same.status).toBe(2);
    const sameJson = JSON.parse(same.stdout) as {
      risk: string;
      autoMerge: boolean;
      error: string | null;
    };
    expect(sameJson.risk).toBe("high");
    expect(sameJson.autoMerge).toBe(false);
    expect(sameJson.error).not.toBeNull();

    const missing = spawnSync("node", [RISK_SCRIPT, "no-such-base", "--json"], {
      cwd: dir,
      encoding: "utf8",
      env: gitEnv(),
    });
    expect(missing.status).toBe(2);
    const missingJson = JSON.parse(missing.stdout) as {
      risk: string;
      autoMerge: boolean;
      error: string | null;
    };
    expect(missingJson.risk).toBe("high");
    expect(missingJson.autoMerge).toBe(false);
    expect(missingJson.error).not.toBeNull();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
