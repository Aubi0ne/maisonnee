// `bun run shots` (après le build) : un serveur par instance du registre (e2e/screens.ts), chacun
// sur une base temporaire et un port libre, puis Playwright écrit `<écran>-<thème>.png` dans
// $SHOTS_DIR. Serveurs, navigateur et bases sont nettoyés quoi qu'il arrive ; code ≠ 0 si une
// capture échoue (code de sortie de Playwright).
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { screens } from "../e2e/screens";
import { fixedClock } from "../src/modules/clock";
import { createCleanup } from "./lib/cleanup";
import { assertBuilt, startServer } from "./lib/server";
import { createTempDatabase, DEMO_FROZEN_NOW, type Instance } from "./seed";

const shotsDir = resolve(process.env["SHOTS_DIR"] ?? "test-results/shots");
const cleanup = createCleanup();

let exitCode = 1;
try {
  assertBuilt();
  const names = screens.map((s) => s.name);
  const duplicate = names.find((name, i) => names.indexOf(name) !== i);
  if (duplicate) throw new Error(`Écran déclaré deux fois dans e2e/screens.ts : ${duplicate}`);

  const clock = fixedClock(Temporal.Instant.from(DEMO_FROZEN_NOW));
  const baseUrls: Partial<Record<Instance, string>> = {};
  const sessions: Partial<Record<Instance, string>> = {};
  const invitations: Partial<Record<Instance, string>> = {};
  const recoveries: Partial<Record<Instance, string>> = {};
  for (const instance of new Set(screens.map((s) => s.instance))) {
    // `recuperation` : le lien de Sam est généré ici, sans toucher au contenu de démo de base.
    const database = await createTempDatabase({
      instance,
      clock,
      ...(instance === "demo" ? { recoveryLinkFor: "Sam" } : {}),
    });
    cleanup.add(database.cleanup);
    if (database.sessionToken) sessions[instance] = database.sessionToken;
    if (database.invitationToken) invitations[instance] = database.invitationToken;
    if (database.recoveryToken) recoveries[instance] = database.recoveryToken;
    const server = await startServer(database.path, { frozenNow: DEMO_FROZEN_NOW });
    cleanup.add(server.stop);
    baseUrls[instance] = server.baseUrl;
  }

  mkdirSync(shotsDir, { recursive: true });
  const playwright = Bun.spawn(
    ["bunx", "playwright", "test", "--project=shots", "--trace", "off"],
    {
      env: {
        ...process.env,
        SHOTS_DIR: shotsDir,
        SHOTS_BASE_URLS: JSON.stringify(baseUrls),
        SHOTS_SESSIONS: JSON.stringify(sessions),
        SHOTS_INVITATIONS: JSON.stringify(invitations),
        SHOTS_RECOVERIES: JSON.stringify(recoveries),
      },
      stdio: ["inherit", "inherit", "inherit"],
    },
  );
  cleanup.add(async () => {
    playwright.kill();
    await playwright.exited;
  });
  exitCode = await playwright.exited;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  exitCode = 1;
} finally {
  await cleanup.run();
}
process.exit(exitCode);
