import { expect, test } from "bun:test";
import { addMember, createTestApp, signUpAdmin, type TestApp } from "../../testing";

type HouseholdBody = {
  household: {
    name: string;
    timeZone: string;
    quietHours: { startHour: number; endHour: number };
    validationRule: string;
  };
};

const householdOf = async (t: TestApp, cookie: string) =>
  ((await (await t.send("/api/me", { cookie })).json()) as HouseholdBody).household;

const patchSettings = (t: TestApp, cookie: string | undefined, json: unknown) =>
  t.send("/api/household/settings", { method: "PATCH", cookie, json });

/** Alex admin et Sam membre, du foyer des Martin. */
async function householdWithSam() {
  const t = createTestApp();
  const alex = await signUpAdmin(t);
  const me = (await (await t.send("/api/me", { cookie: alex.cookie })).json()) as {
    member: { id: string };
  };
  const sam = addMember(t, me.member.id, { name: "Sam", tint: 2 });
  return { t, alex, sam };
}

test("GET /api/me expose les réglages par défaut du foyer", async () => {
  const { t, alex } = await householdWithSam();

  expect(await householdOf(t, alex.cookie)).toEqual({
    name: "La maison des Martin",
    timeZone: "Europe/Paris",
    quietHours: { startHour: 21, endHour: 8 },
    validationRule: "any_other_member",
  });
});

test("un admin change les heures calmes et la règle de validation ; toute la maisonnée les lit", async () => {
  const { t, alex, sam } = await householdWithSam();

  const res = await patchSettings(t, alex.cookie, {
    quietHours: { startHour: 22, endHour: 7 },
    validationRule: "admins",
  });

  expect(res.status).toBe(200);
  const body = (await res.json()) as { me: HouseholdBody };
  expect(body.me.household).toMatchObject({
    quietHours: { startHour: 22, endHour: 7 },
    validationRule: "admins",
  });
  expect(await householdOf(t, sam.cookie)).toMatchObject({
    quietHours: { startHour: 22, endHour: 7 },
    validationRule: "admins",
  });
});

test("une plage qui passe minuit est acceptée telle quelle", async () => {
  const { t, alex } = await householdWithSam();

  const res = await patchSettings(t, alex.cookie, {
    quietHours: { startHour: 23, endHour: 6 },
    validationRule: "any_other_member",
  });

  expect(res.status).toBe(200);
  expect(await householdOf(t, alex.cookie)).toMatchObject({
    quietHours: { startHour: 23, endHour: 6 },
  });
});

test("un membre non admin reçoit 403 et ne change rien", async () => {
  const { t, alex, sam } = await householdWithSam();

  const res = await patchSettings(t, sam.cookie, {
    quietHours: { startHour: 22, endHour: 7 },
    validationRule: "admins",
  });

  expect(res.status).toBe(403);
  expect(await res.json()).toEqual({ error: "forbidden" });
  expect(await householdOf(t, alex.cookie)).toMatchObject({
    quietHours: { startHour: 21, endHour: 8 },
    validationRule: "any_other_member",
  });
});

test("des heures identiques, hors 0–23 ou une règle inconnue sont refusées en 400", async () => {
  const { t, alex } = await householdWithSam();

  const sameHour = await patchSettings(t, alex.cookie, {
    quietHours: { startHour: 8, endHour: 8 },
    validationRule: "admins",
  });
  expect(sameHour.status).toBe(400);
  expect(await sameHour.json()).toEqual({ error: "invalid_quiet_hours" });

  for (const json of [
    { quietHours: { startHour: 24, endHour: 8 }, validationRule: "admins" },
    { quietHours: { startHour: 21, endHour: 8 }, validationRule: "owner" },
    { quietHours: { startHour: 21 }, validationRule: "admins" },
  ]) {
    expect((await patchSettings(t, alex.cookie, json)).status).toBe(400);
  }
  expect(await householdOf(t, alex.cookie)).toMatchObject({
    quietHours: { startHour: 21, endHour: 8 },
    validationRule: "any_other_member",
  });
});

test("changer les réglages sans session est refusé en 401", async () => {
  const { t } = await householdWithSam();

  const res = await patchSettings(t, undefined, {
    quietHours: { startHour: 22, endHour: 7 },
    validationRule: "admins",
  });

  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ error: "unauthorized" });
});
