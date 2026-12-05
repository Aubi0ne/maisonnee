import { expect, test } from "bun:test";
import { createTestApp } from "../../../testing";
import { createHousehold, getMe } from "../server";

const martin = {
  householdName: "La maison des Martin",
  memberName: "Alex",
  timeZone: "Europe/Paris",
};

test("créer le foyer fait de son créateur l'admin, teinte 1, avatar en initiales", () => {
  const t = createTestApp();

  const created = createHousehold(t.storage, t.clock, martin);

  expect(created.ok).toBe(true);
  if (!created.ok) return;
  expect(getMe(t.storage, created.memberId)).toEqual({
    member: {
      id: created.memberId,
      name: "Alex",
      role: "admin",
      tint: 1,
      avatar: { kind: "initials" },
      theme: "auto",
    },
    household: {
      name: "La maison des Martin",
      timeZone: "Europe/Paris",
      quietHours: { startHour: 21, endHour: 8 },
      validationRule: "any_other_member",
    },
    availableTints: [1, 2, 3, 4, 5, 6, 7, 8],
  });
});

test("l'instance n'est plus vide une fois le foyer créé, et une seconde création est refusée", () => {
  const t = createTestApp();
  expect(t.storage.hasHousehold()).toBe(false);

  createHousehold(t.storage, t.clock, martin);
  const second = createHousehold(t.storage, t.clock, { ...martin, householdName: "Autre" });

  expect(t.storage.hasHousehold()).toBe(true);
  expect(second).toEqual({ ok: false, reason: "household_exists" });
});

test("une création invalide ne crée rien", () => {
  const t = createTestApp();

  expect(createHousehold(t.storage, t.clock, { ...martin, memberName: "  " })).toEqual({
    ok: false,
    reason: "invalid_member_name",
  });
  expect(createHousehold(t.storage, t.clock, { ...martin, householdName: "" })).toEqual({
    ok: false,
    reason: "invalid_household_name",
  });
  expect(createHousehold(t.storage, t.clock, { ...martin, timeZone: "Mars/Olympus" })).toEqual({
    ok: false,
    reason: "invalid_time_zone",
  });
  expect(t.storage.hasHousehold()).toBe(false);
});
