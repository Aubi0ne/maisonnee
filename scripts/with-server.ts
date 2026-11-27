// Démarre le serveur de prod (déjà buildé) sur une base SQLite temporaire seulement migrée et un
// port libre, lance la commande passée avec BASE_URL, puis arrête tout et nettoie. Un second serveur
// sert l'instance `demo` (foyer des Martin) : DEMO_BASE_URL et DEMO_SESSION_TOKEN (session d'Alex)
// pour les parcours qui ont besoin d'un foyer déjà là. Un foyer n'existe qu'une fois par instance :
// `BASE_URL` reste vide pour les parcours de création.
// Usage : bun scripts/with-server.ts <commande> [args…]   (utilisé par `e2e`)
import { createCleanup } from "./lib/cleanup";
import { assertBuilt, startServer } from "./lib/server";
import { createTempDatabase } from "./seed";

const command = process.argv.slice(2);
if (command.length === 0) {
  console.error("Usage : bun scripts/with-server.ts <commande> [args…]");
  process.exit(2);
}

const cleanup = createCleanup();
let exitCode = 1;
try {
  assertBuilt();
  const database = await createTempDatabase({ instance: "empty" });
  cleanup.add(database.cleanup);
  const server = await startServer(database.path);
  cleanup.add(server.stop);

  const demo = await createTempDatabase({ instance: "demo" });
  cleanup.add(demo.cleanup);
  const demoServer = await startServer(demo.path);
  cleanup.add(demoServer.stop);

  const child = Bun.spawn(command, {
    env: {
      ...process.env,
      BASE_URL: server.baseUrl,
      DEMO_BASE_URL: demoServer.baseUrl,
      DEMO_SESSION_TOKEN: demo.sessionToken ?? "",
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
