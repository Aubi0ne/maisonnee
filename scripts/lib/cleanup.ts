// Pile de nettoyage des scripts : exécutée une seule fois, en ordre inverse, à la fin normale
// (`finally`) comme sur SIGINT/SIGTERM. Une tâche qui échoue n'empêche pas les suivantes.
type Task = () => unknown;

export function createCleanup() {
  const tasks: Task[] = [];
  let running: Promise<void> | undefined;

  const run = () =>
    (running ??= (async () => {
      for (const task of tasks.toReversed()) {
        try {
          await task();
        } catch (error) {
          console.error("Nettoyage :", error instanceof Error ? error.message : error);
        }
      }
    })());

  for (const [signal, code] of [
    ["SIGINT", 130],
    ["SIGTERM", 143],
  ] as const) {
    process.on(signal, () => void run().finally(() => process.exit(code)));
  }

  return { add: (task: Task) => void tasks.push(task), run };
}
