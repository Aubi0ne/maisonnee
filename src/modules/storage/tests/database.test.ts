import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStorage } from "../server";

const HOLDER = `
import { Database } from "bun:sqlite";
const db = new Database(process.env.DB_PATH, { create: true, strict: true });
db.run("BEGIN EXCLUSIVE");
console.log("locked");
setTimeout(() => {
  db.run("COMMIT");
  db.close(true);
}, 300);
`;

/** Attend que le processus enfant tienne le verrou exclusif. */
async function waitForLock(stream: ReadableStream<Uint8Array>): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let seen = "";
  while (!seen.includes("locked")) {
    const { value, done } = await reader.read();
    if (done) break;
    seen += decoder.decode(value, { stream: true });
  }
  reader.releaseLock();
  if (!seen.includes("locked")) throw new Error("Le verrou exclusif n'a pas été posé.");
}

test("openStorage attend un verrou au lieu d'échouer en SQLITE_BUSY", async () => {
  const dir = mkdtempSync(join(tmpdir(), "maisonnee-db-"));
  const path = join(dir, "test.db");
  const holder = Bun.spawn(["bun", "-e", HOLDER], {
    // Seul l'environnement nécessaire à `bun` : le test ne dépend d'aucun réglage de la session.
    env: { PATH: Bun.env["PATH"], DB_PATH: path },
    stdout: "pipe",
    stderr: "inherit",
  });

  try {
    await waitForLock(holder.stdout);
    // Sans `busy_timeout` avant le passage en WAL, ceci échoue aussitôt en SQLITE_BUSY alors que
    // le verrou est relâché 300 ms plus tard.
    const opened = openStorage(path);
    opened.close();
    await holder.exited;

    // La base reste lisible après la migration et la fermeture.
    const check = new Database(path, { create: false, strict: true });
    expect(check.query("PRAGMA journal_mode").get()).toEqual({ journal_mode: "wal" });
    check.close();
  } finally {
    await holder.exited;
    rmSync(dir, { recursive: true, force: true });
  }
});
