// `bun run check` (ADR 0014) : la seule définition de « c'est vert », identique en local, dans les
// workflows T3 (.t3/workflows) et en CI. Dernière ligne : RESULT: PASS | FAIL (…).
import { adrStep } from "./lib/adr";
import { composeStep } from "./lib/compose";
import { command, runSteps } from "./lib/steps";

const bin = (name: string) => `node_modules/.bin/${name}`;

process.exit(
  await runSteps([
    command("lint", [bin("oxlint"), "--deny-warnings"], 5_000),
    command("format", [bin("oxfmt"), "--check"], 5_000),
    command("types", [bin("tsc"), "-p", "."], 15_000),
    command("seams", ["bun", "run", "--silent", "seams"], 10_000),
    command("features", ["bun", "run", "--silent", "features"], 5_000),
    composeStep(),
    { name: "adr", budgetMs: 5_000, run: () => adrStep() },
    // Un processus par cœur, chaque fichier isolé : la suite complète, sans état partagé.
    command("tests", ["bun", "test", "--parallel"], 60_000),
  ]),
);
