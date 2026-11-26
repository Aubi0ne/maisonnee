// ADR append-only (ADR 0014) : une ADR mergée ne change plus, sauf sa ligne `Status:` (pour dire
// qu'une autre la remplace). Une décision qui change = une nouvelle ADR qui cite l'ancienne.
import type { StepResult } from "./steps";

const ADR_DIR = "docs/adr";
const STATUS_LINE = /^[+-]Status:/;

export type AdrViolation = { readonly file: string; readonly reason: string };

async function git(cwd: string, args: readonly string[]): Promise<string> {
  const proc = Bun.spawn(["git", ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code !== 0) throw new Error(`git ${args.join(" ")} : ${err.trim()}`);
  return out.trim();
}

function onlyStatusChanged(patch: string): boolean {
  return patch
    .split("\n")
    .filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---) /.test(l))
    .every((l) => STATUS_LINE.test(l));
}

/**
 * ADR supprimées ou modifiées au-delà de leur ligne `Status:`. `against` = ce que compare
 * `git diff` : `["--cached"]` (index vs HEAD, pre-commit) ou `[<commit>]` (arbre vs base, check).
 */
export async function findAdrViolations(
  against: readonly string[],
  cwd = process.cwd(),
): Promise<AdrViolation[]> {
  const nameStatus = await git(cwd, [
    "diff",
    "--no-renames",
    "--name-status",
    ...against,
    "--",
    ADR_DIR,
  ]);
  const violations: AdrViolation[] = [];
  for (const line of nameStatus.split("\n").filter(Boolean)) {
    const [kind = "", file = ""] = line.split("\t");
    if (kind === "A") continue;
    if (kind === "D") {
      violations.push({ file, reason: "supprimée" });
      continue;
    }
    const patch = await git(cwd, ["diff", "-U0", ...against, "--", file]);
    if (!onlyStatusChanged(patch)) {
      violations.push({ file, reason: "modifiée au-delà de sa ligne Status:" });
    }
  }
  return violations;
}

/**
 * Base de comparaison de `check` : la branche cible en CI (pull request), sinon le point de départ
 * de la branche par rapport à origin/main ; `undefined` quand il n'y a rien à comparer.
 */
async function checkBase(cwd: string): Promise<string | undefined> {
  const baseRef = process.env["GITHUB_BASE_REF"];
  if (process.env["CI"]) {
    if (!baseRef) return undefined;
    await git(cwd, ["fetch", "--no-tags", "--depth=1", "origin", baseRef]);
    return git(cwd, ["rev-parse", "FETCH_HEAD"]);
  }
  try {
    return await git(cwd, ["merge-base", "HEAD", "origin/main"]);
  } catch {
    return undefined;
  }
}

export function formatViolations(violations: readonly AdrViolation[]): string {
  return [
    ...violations.map((v) => `${v.file} : ${v.reason}`),
    "Une ADR est append-only : écrire une nouvelle ADR qui la remplace (seule la ligne Status: de",
    "l'ancienne peut changer, ex. « Status: superseded by ADR 0012 »).",
  ].join("\n");
}

export async function adrStep(against?: readonly string[]): Promise<StepResult> {
  const cwd = process.cwd();
  const base = against ?? (await checkBase(cwd).then((b) => (b ? [b] : undefined)));
  if (!base) return { ok: true, output: "pas de base de comparaison" };
  const violations = await findAdrViolations(base, cwd);
  return violations.length === 0
    ? { ok: true, output: "" }
    : { ok: false, output: formatViolations(violations) };
}
