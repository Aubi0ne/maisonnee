// Exécution des vérifications de `check` et du pre-commit (ADR 0014) : étapes en parallèle, sortie
// d'une étape affichée seulement si elle échoue, budget de temps qui avertit sans bloquer, et une
// dernière ligne stable pour les agents : `RESULT: PASS` ou `RESULT: FAIL (<étapes>)`.

export type StepResult = { readonly ok: boolean; readonly output: string };

export type Step = {
  readonly name: string;
  /** Au-delà, un avertissement est affiché (jamais un échec). */
  readonly budgetMs: number;
  readonly run: () => Promise<StepResult>;
};

/** Étape qui lance une commande ; elle échoue si le code de sortie n'est pas 0. */
export function command(
  name: string,
  cmd: readonly string[],
  budgetMs: number,
  env: Readonly<Record<string, string>> = {},
): Step {
  return {
    name,
    budgetMs,
    run: async () => {
      const proc = Bun.spawn([...cmd], {
        stdout: "pipe",
        stderr: "pipe",
        env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1", ...env },
      });
      const [stdout, stderr, code] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ]);
      return { ok: code === 0, output: `${stdout}${stderr}`.trim() };
    },
  };
}

type Timed = StepResult & { readonly step: Step; readonly ms: number };

async function timed(step: Step): Promise<Timed> {
  const start = performance.now();
  let result: StepResult;
  try {
    result = await step.run();
  } catch (error) {
    result = { ok: false, output: error instanceof Error ? error.message : String(error) };
  }
  return { ...result, step, ms: Math.round(performance.now() - start) };
}

/** Lance les étapes en parallèle, affiche le bilan et renvoie le code de sortie. */
export async function runSteps(steps: readonly Step[]): Promise<number> {
  const results = await Promise.all(steps.map(timed));

  const failures = results.filter((r) => !r.ok);
  for (const f of failures) {
    console.log(`\n── ${f.step.name} : échec ──\n${f.output || "(aucune sortie)"}`);
  }
  console.log("");
  for (const r of results) {
    const over = r.ms > r.step.budgetMs ? `  ⚠ budget ${r.step.budgetMs} ms dépassé` : "";
    console.log(`${r.ok ? "✔" : "✘"} ${r.step.name} (${r.ms} ms)${over}`);
  }

  const failed = failures.map((f) => f.step.name);
  console.log(failed.length === 0 ? "RESULT: PASS" : `RESULT: FAIL (${failed.join(", ")})`);
  return failed.length === 0 ? 0 : 1;
}
