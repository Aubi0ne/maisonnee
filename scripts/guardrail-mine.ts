// `bun run guardrail:mine` : agrège les findings des runs Archon (leurs `pr.md`) pour repérer les
// corrections qui reviennent. Ne propose pas de règle lui-même : il rend le corpus lisible, l'humain
// ou l'agent choisit l'étage de l'échelle (docs/architecture-contract.md §6).
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { Glob } from "bun";
import { mergeFindings, parseFindings, renderReport } from "./lib/guardrail-mine";

type Args = { readonly dirs: readonly string[]; readonly out: string | null };

function parseArgs(argv: readonly string[]): Args {
  const dirs: string[] = [];
  let out: string | null = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];
    if (arg === "--dir" && next) {
      dirs.push(next);
      index += 1;
    } else if (arg === "--out" && next) {
      out = next;
      index += 1;
    }
  }
  return {
    dirs: dirs.length > 0 ? dirs : defaultDirs(),
    out,
  };
}

/** Les corps de PR produits par les runs (Archon et le harness T3). */
export function corpusFiles(dir: string): readonly string[] {
  const patterns = [
    "workspaces/*/*/artifacts/runs/*/pr.md",
    "workspaces/*/*/artifacts/runs/*/pr-body.md",
    "runs/*/pr-body.md",
    "runs/*/pr.md",
  ];
  return patterns
    .flatMap((pattern) => Array.from(new Glob(pattern).scanSync({ cwd: dir, absolute: true })))
    .toSorted();
}

function defaultDirs(): readonly string[] {
  return [
    process.env["ARCHON_HOME"] ?? join(homedir(), "data/archon"),
    join(homedir(), ".local/state/home-repo"),
  ];
}

function main(argv: readonly string[]): number {
  const args = parseArgs(argv);
  const sources = args.dirs.flatMap(corpusFiles);
  if (sources.length === 0) {
    console.log(`Aucun run trouvé dans ${args.dirs.join(", ")}`);
    return 0;
  }
  const findings = mergeFindings(
    sources.flatMap((file) => parseFindings(readFileSync(file, "utf8"))),
  );
  const report = `${renderReport(findings)}\n\n_Sources : ${sources.length} run(s) — ${args.dirs.join(", ")}_\n`;
  if (args.out) {
    writeFileSync(args.out, report);
    console.log(
      `${findings.length} finding(s) depuis ${sources.length} run(s) → ${resolve(args.out)}`,
    );
  } else {
    console.log(report);
  }
  return 0;
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
