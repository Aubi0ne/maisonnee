// Cartes de feature (docs/features/*.md) : la version exécutable d'un critère d'acceptation.
// Étape de `check` : une carte sans section, sans preuve exécutable, ou qui cite un écran, un script
// ou un fichier de test inexistant échoue. Un écran sans carte est un avertissement (dette).
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export type Proof = { readonly criterion: string; readonly command: string };

export type FeatureMap = {
  readonly file: string;
  readonly title: string | null;
  readonly sections: readonly string[];
  readonly proofs: readonly Proof[];
  readonly screens: readonly string[];
};

export type Problem = { readonly file: string; readonly reason: string };

export const REQUIRED_SECTIONS = [
  "Ce que ça fait",
  "Preuves",
  "Écrans",
  "Hors périmètre",
  "Risques connus",
] as const;

const SECTION = /^##\s+(.+?)\s*$/;
const BULLET = /^-\s+(.+?)\s*$/;
const BACKTICK = /`([^`]+)`/;
const SEPARATOR = /^\|[\s:|-]+\|$/;

/** Cellules d'une ligne de tableau markdown, sans les pipes de bord. */
function cells(line: string): readonly string[] {
  return line
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

/** Découpe le markdown en sections `## Titre` → lignes du corps. */
function bySection(lines: readonly string[]): Map<string, readonly string[]> {
  const sections = new Map<string, string[]>();
  let current = "";
  for (const line of lines) {
    const match = SECTION.exec(line);
    if (match?.[1]) {
      current = match[1];
      sections.set(current, []);
      continue;
    }
    if (current) sections.get(current)?.push(line);
  }
  return sections;
}

function parseProofs(lines: readonly string[]): readonly Proof[] {
  const proofs: Proof[] = [];
  for (const line of lines) {
    if (!line.trim().startsWith("|") || SEPARATOR.test(line.trim())) continue;
    const row = cells(line.trim());
    const criterion = row[0] ?? "";
    const command = row[1] ?? "";
    if (criterion === "Critère" || command === "Commande") continue;
    proofs.push({ criterion, command: BACKTICK.exec(command)?.[1] ?? command });
  }
  return proofs;
}

function parseScreens(lines: readonly string[]): readonly string[] {
  return lines
    .map((line) => BULLET.exec(line.trim())?.[1])
    .filter((text): text is string => text !== undefined)
    .map((text) => BACKTICK.exec(text)?.[1] ?? text)
    .filter((text) => text.length > 0);
}

export function parseFeatureMap(file: string, markdown: string): FeatureMap {
  const lines = markdown.split("\n");
  const title =
    lines
      .find((line) => line.startsWith("# "))
      ?.slice(2)
      .trim() ?? null;
  const sections = bySection(lines);
  return {
    file,
    title,
    sections: [...sections.keys()],
    proofs: parseProofs(sections.get("Preuves") ?? []),
    screens: parseScreens(sections.get("Écrans") ?? []),
  };
}

export type World = {
  readonly screens: ReadonlySet<string>;
  readonly scripts: ReadonlySet<string>;
  readonly exists: (path: string) => boolean;
};

/** Raison pour laquelle une commande de preuve n'est pas exécutable, ou null si elle l'est. */
function scriptProblem(target: string, world: World): string | null {
  return world.scripts.has(target)
    ? null
    : `script inconnu de package.json : « bun run ${target} »`;
}

function testProblem(target: string, world: World): string | null {
  return world.exists(target) ? null : `fichier de test introuvable : ${target}`;
}

type Verb = (target: string, world: World) => string | null;

const VERBS: Record<string, Verb> = {
  run: scriptProblem,
  test: testProblem,
  x: () => null,
  exec: () => null,
};

function commandProblem(command: string, world: World): string | null {
  const [bin = "", verb = "", target = ""] = command.split(/\s+/);
  if (bin === "just") return null;
  if (bin !== "bun") {
    return `commande non exécutable (attendu « bun … » ou « just … ») : ${command}`;
  }
  const handler = VERBS[verb];
  return handler ? handler(target, world) : `commande non reconnue : ${command}`;
}

export function validateFeatureMap(map: FeatureMap, world: World): readonly Problem[] {
  const problems: Problem[] = [];
  const check = (reason: string | null) => {
    if (reason) problems.push({ file: map.file, reason });
  };

  check(map.title ? null : "titre « # Nom » absent");
  for (const section of REQUIRED_SECTIONS) {
    check(map.sections.includes(section) ? null : `section « ## ${section} » absente`);
  }
  check(map.proofs.length > 0 ? null : "aucune preuve dans « ## Preuves »");
  check(map.screens.length > 0 ? null : "aucun écran dans « ## Écrans »");
  for (const screen of map.screens) {
    check(world.screens.has(screen) ? null : `écran inconnu de e2e/screens.ts : ${screen}`);
  }
  for (const proof of map.proofs) {
    check(proof.criterion ? null : "ligne de preuve sans critère");
    check(commandProblem(proof.command, world));
  }
  return problems;
}

/** Écrans du registre des captures (`e2e/screens.ts`), dans l'ordre du fichier. */
export function screensFromRegistry(source: string): ReadonlySet<string> {
  return new Set([...source.matchAll(/name:\s*"([^"]+)"/g)].map((match) => match[1] ?? ""));
}

function readFile(path: string): string {
  return readFileSync(path, "utf8");
}

function worldFromCwd(cwd: string): World {
  const registry = join(cwd, "e2e/screens.ts");
  const manifest = join(cwd, "package.json");
  const screens = existsSync(registry)
    ? screensFromRegistry(readFile(registry))
    : new Set<string>();
  const scripts = existsSync(manifest)
    ? new Set(
        Object.keys(
          (JSON.parse(readFile(manifest)) as { scripts?: Record<string, string> }).scripts ?? {},
        ),
      )
    : new Set<string>();
  return { screens, scripts, exists: (path) => existsSync(join(cwd, path)) };
}

export function featureFiles(cwd: string): readonly string[] {
  const dir = join(cwd, "docs/features");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".md") && name !== "_template.md" && name !== "README.md")
    .toSorted();
}

export function main(cwd = process.cwd()): number {
  const world = worldFromCwd(cwd);
  const files = featureFiles(cwd);
  const maps = files.map((file) =>
    parseFeatureMap(file, readFile(join(cwd, "docs/features", file))),
  );
  const problems = maps.flatMap((map) => validateFeatureMap(map, world));

  const claimed = new Set(maps.flatMap((map) => map.screens));
  const unclaimed = [...world.screens].filter((screen) => !claimed.has(screen));

  for (const problem of problems) console.log(`✘ ${problem.file} : ${problem.reason}`);
  if (unclaimed.length > 0) {
    console.log(`⚠ écran(s) sans carte de feature : ${unclaimed.join(", ")}`);
  }
  const state = problems.length === 0 ? "PASS" : "FAIL";
  console.log(
    `${state} — ${maps.length} carte(s), ${problems.length} problème(s), ${unclaimed.length} écran(s) non couvert(s)`,
  );
  return problems.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exit(main());
