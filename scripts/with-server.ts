// Démarre le serveur de prod (déjà buildé) sur des bases SQLite temporaires et des ports libres,
// lance la commande passée avec les URLs, puis arrête tout et nettoie.
// - `BASE_URL` : instance `empty`, seulement migrée, pour les parcours de création.
// - `DEMO_BASE_URL` + `DEMO_SESSION_TOKEN` : instance `demo` (foyer des Martin), session d'Alex.
// - `TASK_FORM_BASE_URL` + `TASK_FORM_SESSION_TOKEN` : instance `tasks` (mêmes membres, sans
//   tâches), pour le formulaire de tâche qui modifie le foyer sans perturber les listes observées.
// - `A11Y_INSTANCES` : une instance dédiée par valeur d'`instance` du registre d'écrans, pour que
//   le spec axe tourne sans subir les mutations des autres parcours (création de foyer,
//   invitations…). Chaque entrée porte aussi `sessionToken`, `invitationToken`, `recoveryToken`.
// Usage : bun scripts/with-server.ts <commande> [args…]   (utilisé par `e2e`)
import { screens } from "../e2e/screens";
import { createCleanup } from "./lib/cleanup";
import { startInstances } from "./lib/instances";
import { assertBuilt } from "./lib/server";

const command = process.argv.slice(2);
if (command.length === 0) {
  console.error("Usage : bun scripts/with-server.ts <commande> [args…]");
  process.exit(2);
}

const cleanup = createCleanup();
let exitCode = 1;
try {
  assertBuilt();
  const core = await startInstances(["empty", "demo", "tasks"]);
  cleanup.add(core.stop);
  const { empty, demo, tasks } = core.byName;
  if (!empty || !demo || !tasks) throw new Error("Instances de base incomplètes.");

  const a11y = await startInstances([...new Set(screens.map((screen) => screen.instance))]);
  cleanup.add(a11y.stop);

  const child = Bun.spawn(command, {
    env: {
      ...process.env,
      BASE_URL: empty.baseUrl,
      DEMO_BASE_URL: demo.baseUrl,
      DEMO_SESSION_TOKEN: demo.sessionToken ?? "",
      TASK_FORM_BASE_URL: tasks.baseUrl,
      TASK_FORM_SESSION_TOKEN: tasks.sessionToken ?? "",
      A11Y_INSTANCES: JSON.stringify(a11y.byName),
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
