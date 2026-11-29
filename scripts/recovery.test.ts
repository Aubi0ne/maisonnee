import { expect, test } from "bun:test";
import { systemClock } from "../src/modules/clock";
import { openStorage } from "../src/modules/storage/server";
import { createApp } from "../src/server/app";
import { createTempDatabase } from "./seed";

const ORIGIN = "https://maisonnee.example";

/** Lance la commande opérateur comme le ferait `bun run recovery` dans le conteneur. */
async function runRecovery(args: string[], env: Record<string, string>) {
  const child = Bun.spawn(["bun", "scripts/recovery.ts", ...args], {
    env: { ...process.env, ORIGIN, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { stdout: stdout.trim(), stderr: stderr.trim(), code };
}

test("affiche un lien de récupération valable pour le membre nommé, sans tenir compte de la casse", async () => {
  const database = await createTempDatabase({ instance: "demo", env: {} });
  try {
    const run = await runRecovery(["sAM"], { DATABASE_PATH: database.path });

    expect(run.code).toBe(0);
    expect(run.stdout).toMatch(new RegExp(`^${ORIGIN}/recuperation#[\\w-]{43}$`));
    const token = run.stdout.split("#")[1];
    const storage = openStorage(database.path);
    try {
      const app = createApp({ storage, clock: systemClock, rpId: "localhost", origin: ORIGIN });
      const res = await app.request("/api/recovery/preview", {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ token }),
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ member: { name: "Sam" } });
    } finally {
      storage.close();
    }
  } finally {
    database.cleanup();
  }
});

test("un membre introuvable donne un code de sortie non nul et un message", async () => {
  const database = await createTempDatabase({ instance: "demo", env: {} });
  try {
    const run = await runRecovery(["Personne"], { DATABASE_PATH: database.path });

    expect(run.code).not.toBe(0);
    expect(run.stdout).toBe("");
    expect(run.stderr).toContain("Personne");
  } finally {
    database.cleanup();
  }
});

test("sans nom, la commande explique son usage et échoue", async () => {
  const database = await createTempDatabase({ instance: "demo", env: {} });
  try {
    const run = await runRecovery([], { DATABASE_PATH: database.path });

    expect(run.code).not.toBe(0);
    expect(run.stderr).toContain("bun run recovery");
  } finally {
    database.cleanup();
  }
});

test("une base introuvable échoue sans en créer une", async () => {
  const run = await runRecovery(["Alex"], { DATABASE_PATH: "/nonexistent/maisonnee.db" });

  expect(run.code).not.toBe(0);
  expect(run.stderr).toContain("/nonexistent/maisonnee.db");
});
