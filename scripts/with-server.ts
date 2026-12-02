// Démarre le serveur de prod (déjà buildé) sur une base SQLite temporaire seulement migrée et un
// port libre, lance la commande passée avec BASE_URL, puis arrête tout et nettoie. Un second serveur
// sert l'instance `demo` (foyer des Martin) : DEMO_BASE_URL et DEMO_SESSION_TOKEN (session d'Alex)
// pour les parcours qui ont besoin d'un foyer déjà là. Un troisième sert `tasks` (mêmes membres,
// sans tâches) : TASK_FORM_BASE_URL et TASK_FORM_SESSION_TOKEN pour le formulaire de tâche, qui
// modifie le foyer sans perturber les listes observées ailleurs. Un foyer n'existe qu'une fois par
// instance : `BASE_URL` reste vide pour les parcours de création.
// Usage : bun scripts/with-server.ts <commande> [args…]   (utilisé par `e2e`)
import { fixedClock } from "../src/modules/clock";
import { createCleanup } from "./lib/cleanup";
import { assertBuilt, startServer } from "./lib/server";
import { createTempDatabase, DEMO_FROZEN_NOW } from "./seed";

const command = process.argv.slice(2);
if (command.length === 0) {
  console.error("Usage : bun scripts/with-server.ts <commande> [args…]");
  process.exit(2);
}

const cleanup = createCleanup();
let exitCode = 1;
try {
  assertBuilt();
  const clock = fixedClock(Temporal.Instant.from(DEMO_FROZEN_NOW));
  const database = await createTempDatabase({ instance: "empty", clock });
  cleanup.add(database.cleanup);
  const server = await startServer(database.path, { frozenNow: DEMO_FROZEN_NOW });
  cleanup.add(server.stop);

  const demo = await createTempDatabase({ instance: "demo", clock });
  cleanup.add(demo.cleanup);
  const demoServer = await startServer(demo.path, { frozenNow: DEMO_FROZEN_NOW });
  cleanup.add(demoServer.stop);

  const taskForm = await createTempDatabase({ instance: "tasks", clock });
  cleanup.add(taskForm.cleanup);
  const taskFormServer = await startServer(taskForm.path, { frozenNow: DEMO_FROZEN_NOW });
  cleanup.add(taskFormServer.stop);

  const child = Bun.spawn(command, {
    env: {
      ...process.env,
      BASE_URL: server.baseUrl,
      DEMO_BASE_URL: demoServer.baseUrl,
      DEMO_SESSION_TOKEN: demo.sessionToken ?? "",
      TASK_FORM_BASE_URL: taskFormServer.baseUrl,
      TASK_FORM_SESSION_TOKEN: taskForm.sessionToken ?? "",
    },
    stdio: ["inherit", "inherit", "inherit"],
  });
  cleanup.add(async () => {
    child.kill();
    await child.exited;
  });
  exitCode = await child.exited;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
} finally {
  await cleanup.run();
}
process.exit(exitCode);
