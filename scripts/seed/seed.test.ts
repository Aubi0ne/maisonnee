import { expect, test } from "bun:test";
import { fixedClock, systemClock } from "../../src/modules/clock";
import { openStorage } from "../../src/modules/storage/server";
import { createApp } from "../../src/server/app";
import type { TasksPayload } from "../../src/modules/tasks";
import { createTempDatabase, DEMO_FROZEN_NOW } from "./index";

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

test("l'instance demo contient le foyer des Martin avec Alex admin 🦊 et un jeton de session pour Alex", async () => {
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
        avatar: { kind: "emoji", emoji: "🦊" },
        theme: "auto",
      },
      household: {
        name: "La maison des Martin",
        timeZone: "Europe/Paris",
        quietHours: { startHour: 21, endHour: 8 },
        validationRule: "any_other_member",
      },
      // Sam (seed demo) a la teinte 2 : elle n'est plus proposée à Alex.
      availableTints: [1, 3, 4, 5, 6, 7, 8],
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

test("l'instance demo a Sam 🐼 (membre, teinte 2) et une invitation en attente « Pour Camille » dont le jeton est rendu", async () => {
  const database = await createTempDatabase({ instance: "demo", env: {} });
  const storage = openStorage(database.path);
  try {
    const app = createApp({ storage, clock: systemClock, rpId: "localhost", origin: ORIGIN });
    const cookie = `__Host-session=${database.sessionToken}`;

    const household = await app.request("/api/household", { headers: { cookie } });
    const invitations = await app.request("/api/invitations", { headers: { cookie } });
    const preview = await app.request("/api/join/preview", {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ token: database.invitationToken }),
    });

    expect(await household.json()).toEqual({
      members: [
        expect.objectContaining({ name: "Alex", role: "admin", tint: 1 }),
        {
          id: expect.any(String),
          name: "Sam",
          role: "member",
          tint: 2,
          avatar: { kind: "emoji", emoji: "🐼" },
          theme: "auto",
          joinedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        },
      ],
    });
    expect(await invitations.json()).toEqual({
      invitations: [expect.objectContaining({ label: "Camille" })],
      full: false,
    });
    expect(await preview.json()).toEqual({
      household: { name: "La maison des Martin" },
      invitedBy: { name: "Alex" },
      label: "Camille",
    });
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

test("l'instance demo n'a pas de lien de récupération, sauf si la capture en demande un pour Sam", async () => {
  const plain = await createTempDatabase({ instance: "demo", env: {} });
  const asked = await createTempDatabase({ instance: "demo", env: {}, recoveryLinkFor: "Sam" });
  const storage = openStorage(asked.path);
  try {
    const app = createApp({ storage, clock: systemClock, rpId: "localhost", origin: ORIGIN });

    const res = await app.request("/api/recovery/preview", {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ token: asked.recoveryToken }),
    });

    expect(plain.recoveryToken).toBeUndefined();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ member: { name: "Sam" } });
  } finally {
    storage.close();
    plain.cleanup();
    asked.cleanup();
  }
});

test("l'instance demo seedée avec DEMO_FROZEN_NOW produit des dates déterministes", async () => {
  const clock = fixedClock(Temporal.Instant.from(DEMO_FROZEN_NOW));
  const database = await createTempDatabase({ instance: "demo", env: {}, clock });
  const storage = openStorage(database.path);
  try {
    const app = createApp({
      storage,
      clock,
      rpId: "localhost",
      origin: ORIGIN,
      frozenClock: true,
    });
    const cookie = `__Host-session=${database.sessionToken}`;

    const household = await app.request("/api/household", { headers: { cookie } });
    const invitations = await app.request("/api/invitations", { headers: { cookie } });

    expect(await household.json()).toEqual({
      members: [
        expect.objectContaining({ name: "Alex", joinedOn: "2026-11-24" }),
        expect.objectContaining({ name: "Sam", joinedOn: "2026-11-24" }),
      ],
    });
    expect(await invitations.json()).toEqual({
      invitations: [
        expect.objectContaining({
          label: "Camille",
          createdAt: "2026-11-24T17:30:00Z",
          expiresAt: "2026-12-01T17:30:00Z",
        }),
      ],
      full: false,
    });
  } finally {
    storage.close();
    database.cleanup();
  }
});

test("l'instance demo à l'horloge figée contient les tâches de la maquette d'Aujourd'hui", async () => {
  const clock = fixedClock(Temporal.Instant.from(DEMO_FROZEN_NOW));
  const database = await createTempDatabase({ instance: "demo", env: {}, clock });
  const storage = openStorage(database.path);
  try {
    const app = createApp({ storage, clock, rpId: "localhost", origin: ORIGIN });
    const res = await app.request("/api/tasks", {
      headers: { cookie: `__Host-session=${database.sessionToken}` },
    });
    const payload = (await res.json()) as TasksPayload;
    const summary = payload.tasks.map((task) => ({
      title: task.title,
      section: task.state.section,
      reason: task.state.reason,
    }));

    expect(payload.today).toBe("2026-11-24");
    expect(payload.todayLabel).toBe("Mardi 24 novembre");
    expect(summary).toEqual([
      { title: "Poubelle jaune", section: "late", reason: "Prévue jeudi" },
      {
        title: "Lessive",
        section: "todo",
        reason: "« Étendre » · en retard depuis 2 h ⏰",
      },
      { title: "Promenade du chien", section: "todo", reason: "Tous les jours" },
      { title: "Lancer le Roomba", section: "todo", reason: "3 j sans · max 3 j" },
      { title: "Vaisselle du midi", section: "done", reason: "Faite à 13:20" },
      {
        title: "Recharger le poêle",
        section: "done",
        reason: "Faite par Sam à 15:10 · coup de main",
      },
      { title: "Courses (Jow)", section: "tomorrow", reason: "Prévue demain" },
      { title: "Réparer le vélo", section: "todo", reason: "Prévue aujourd’hui" },
      { title: "Récupérer le colis", section: "hidden", reason: "Prévue lundi" },
    ]);
  } finally {
    storage.close();
    database.cleanup();
  }
});
