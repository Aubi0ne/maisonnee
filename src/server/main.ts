import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fixedClock, systemClock } from "../modules/clock";
import { openStorage } from "../modules/storage/server";
import { createApp } from "./app";
import { loadConfig, type Config } from "./config";

let config: Config;
try {
  config = loadConfig(process.env);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const frozenClock = config.frozenNow !== undefined;
const clock = config.frozenNow ? fixedClock(config.frozenNow) : systemClock;
if (config.frozenNow) {
  console.warn(`ATTENTION : horloge figée sur ${config.frozenNow.toString()} (FROZEN_NOW)`);
}

mkdirSync(dirname(resolve(config.databasePath)), { recursive: true });
const storage = openStorage(config.databasePath);

// Chemins relatifs au dossier de travail (racine du repo, `/app` dans l'image) : identiques que le
// serveur tourne depuis les sources ou depuis le bundle `dist/server/main.js`.
const webRoot = config.nodeEnv === "production" ? resolve("dist/web") : undefined;
const app = createApp({
  storage,
  clock,
  rpId: config.rpId,
  origin: config.origin,
  webRoot,
  frozenClock,
});

const server = Bun.serve({ port: config.port, fetch: app.fetch });
console.log(`Maisonnée écoute sur ${server.url.href.replace(/\/$/, "")} (${config.nodeEnv})`);

function shutdown() {
  void server.stop().finally(() => {
    storage.close();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
