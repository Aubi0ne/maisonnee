import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createApp } from "./app";
import { systemClock } from "./clock";
import { loadConfig, type Config } from "./config";
import { openDatabase } from "./db/client";

let config: Config;
try {
  config = loadConfig(process.env);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

mkdirSync(dirname(resolve(config.databasePath)), { recursive: true });
const { db, sqlite } = openDatabase(config.databasePath);

const webRoot =
  config.nodeEnv === "production" ? new URL("../../dist", import.meta.url).pathname : undefined;
const app = createApp({ db, clock: systemClock, webRoot });

const server = Bun.serve({ port: config.port, fetch: app.fetch });
console.log(`Maisonnée écoute sur ${server.url.href.replace(/\/$/, "")} (${config.nodeEnv})`);

function shutdown() {
  void server.stop().finally(() => {
    sqlite.close();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
