// Pre-commit (ADR 0014), installé par `bun install` (core.hooksPath = .githooks) : corrige à la place
// de l'auteur puis n'affiche que ce qui reste à corriger à la main.
//   1. refuse les fichiers partiellement indexés (le correctif ré-indexe des fichiers entiers) ;
//   2. `oxlint --fix` puis `oxfmt` sur les fichiers indexés, qui sont ré-indexés ;
//   3. en parallèle : lint restant, types, seams et ADR append-only.
// Inutile de lancer lint --fix ou format avant de commiter : ce hook le fait.
import { adrStep } from "./lib/adr";
import { command, runSteps } from "./lib/steps";

const LINTABLE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const FORMATTABLE = /\.(ts|tsx|js|jsx|mjs|cjs|json|jsonc|css)$/;
const bin = (name: string) => `node_modules/.bin/${name}`;

async function run(cmd: readonly string[]): Promise<string> {
  const proc = Bun.spawn([...cmd], { stdout: "pipe", stderr: "pipe" });
  const [out] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
  return out;
}

const files = async (cmd: readonly string[]) => (await run(cmd)).split("\0").filter(Boolean);

const staged = await files(["git", "diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"]);
const unstaged = new Set(await files(["git", "diff", "--name-only", "-z"]));
const partial = staged.filter((f) => unstaged.has(f));
if (partial.length > 0) {
  console.log(
    [
      "Fichiers partiellement indexés (le pre-commit corrige et ré-indexe des fichiers entiers) :",
      ...partial.map((f) => `  ${f}`),
      "→ `git add` ces fichiers en entier (ou mettre de côté le reste), puis recommiter.",
      "RESULT: FAIL (partiel)",
    ].join("\n"),
  );
  process.exit(1);
}

const lintable = staged.filter((f) => LINTABLE.test(f));
const formattable = staged.filter((f) => FORMATTABLE.test(f));
if (lintable.length > 0)
  await run([bin("oxlint"), "--fix", "--no-error-on-unmatched-pattern", ...lintable]);
if (formattable.length > 0)
  await run([bin("oxfmt"), "--no-error-on-unmatched-pattern", ...formattable]);
const touched = [...new Set([...lintable, ...formattable])];
if (touched.length > 0) await run(["git", "add", "--", ...touched]);

process.exit(
  await runSteps([
    ...(lintable.length > 0
      ? [
          command(
            "lint",
            [bin("oxlint"), "--deny-warnings", "--no-error-on-unmatched-pattern", ...lintable],
            3_000,
          ),
        ]
      : []),
    command("types", [bin("tsc"), "-p", "."], 15_000),
    command("seams", ["bun", "run", "--silent", "seams"], 10_000),
    { name: "adr", budgetMs: 2_000, run: () => adrStep(["--cached"]) },
  ]),
);
