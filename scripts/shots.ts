// `bun run shots` (après le build) : un serveur par instance du registre (e2e/screens.ts), chacun
// sur une base temporaire et un port libre, puis Playwright écrit `<écran>-<thème>.png` dans
// $SHOTS_DIR. Serveurs, navigateur et bases sont nettoyés quoi qu'il arrive ; code ≠ 0 si une
// capture manque.
import { existsSync, mkdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { screens } from "../e2e/screens";
import { createCleanup } from "./lib/cleanup";
import { assertBuilt, startServer } from "./lib/server";
import { createTempDatabase, type Instance } from "./seed";

const shotsDir = resolve(process.env.SHOTS_DIR ?? "test-results/shots");
const startedAt = Date.now();
const cleanup = createCleanup();

let exitCode = 1;
try {
  assertBuilt();
  const names = screens.map((s) => s.name);
  const duplicate = names.find((name, i) => names.indexOf(name) !== i);
  if (duplicate) throw new Error(`Écran déclaré deux fois dans e2e/screens.ts : ${duplicate}`);

  const baseUrls: Partial<Record<Instance, string>> = {};
  for (const instance of new Set(screens.map((s) => s.instance))) {
    const database = await createTempDatabase({ instance });
    cleanup.add(database.cleanup);
    const server = await startServer(database.path);
    cleanup.add(server.stop);
    baseUrls[instance] = server.baseUrl;
  }

  mkdirSync(shotsDir, { recursive: true });
  const playwright = Bun.spawn(
    ["bunx", "playwright", "test", "--project=shots", "--trace", "off"],
    {
      env: { ...process.env, SHOTS_DIR: shotsDir, SHOTS_BASE_URLS: JSON.stringify(baseUrls) },
      stdio: ["inherit", "inherit", "inherit"],
    },
  );
  cleanup.add(async () => {
    playwright.kill();
    await playwright.exited;
  });
  exitCode = await playwright.exited;

  // Une capture absente ou antérieure à ce lancement compte comme un échec.
  const missing = names
    .flatMap((name) => [`${name}-light.png`, `${name}-dark.png`])
    .filter((file) => {
      const path = join(shotsDir, file);
      return !existsSync(path) || statSync(path).mtimeMs < startedAt;
    });
  if (missing.length > 0) {
    console.error(`Captures manquantes dans ${shotsDir} : ${missing.join(", ")}`);
    exitCode ||= 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  exitCode = 1;
} finally {
  await cleanup.run();
}
process.exit(exitCode);
