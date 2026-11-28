import { expect, test } from "bun:test";
import { systemClock } from "../../src/modules/clock";
import { openStorage } from "../../src/modules/storage/server";
import { createApp } from "../../src/server/app";
import { createTempDatabase } from "./index";

const ORIGIN = "http://localhost:3000";

test("refuse de tourner si NODE_ENV=production, sans rien seeder", async () => {
  let seeded = false;

  const run = createTempDatabase({
    instance: "demo",
    env: { NODE_ENV: "production" },
    seeders: [() => void (seeded = true)],
  });

  await expect(run).rejects.toThrow("Le seed démo refuse de tourner en production");
  expect(seeded).toBe(false);
});

test("l'instance demo contient le foyer des Martin avec Alex admin et un jeton de session pour Alex", async () => {
  const database = await createTempDatabase({ instance: "demo", env: {} });
  const storage = openStorage(database.path);
  try {
    const app = createApp({ storage, clock: systemClock, rpId: "localhost", origin: ORIGIN });

    const res = await app.request("/api/me", {
      headers: { cookie: `__Host-session=${database.sessionToken}` },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      member: {
        id: expect.any(String),
        name: "Alex",
        role: "admin",
        tint: 1,
        avatar: { kind: "initials" },
        theme: "auto",
      },
      household: { name: "La maison des Martin", timeZone: "Europe/Paris" },
      availableTints: [1, 2, 3, 4, 5, 6, 7, 8],
    });
  } finally {
    storage.close();
    database.cleanup();
  }
});

test("l'instance demo donne à Alex une passkey, listée dans son profil", async () => {
  const database = await createTempDatabase({ instance: "demo", env: {} });
  const storage = openStorage(database.path);
  try {
    const app = createApp({ storage, clock: systemClock, rpId: "localhost", origin: ORIGIN });

    const res = await app.request("/api/me/passkeys", {
      headers: { cookie: `__Host-session=${database.sessionToken}` },
    });

    expect(res.status).toBe(200);
    expect(((await res.json()) as { deviceName: string }[]).map((p) => p.deviceName)).toEqual([
      "Mac · Safari",
    ]);
  } finally {
    storage.close();
    database.cleanup();
  }
});

test("l'instance empty n'a ni foyer ni session", async () => {
  const database = await createTempDatabase({ instance: "empty", env: {} });
  const storage = openStorage(database.path);
  try {
    expect(storage.hasHousehold()).toBe(false);
    expect(database.sessionToken).toBeUndefined();
  } finally {
    storage.close();
    database.cleanup();
  }
});
