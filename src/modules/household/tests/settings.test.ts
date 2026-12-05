import { expect, test } from "bun:test";
import { addMember, createTestApp, MARTIN } from "../../../testing";
import { createHousehold, getMe, updateHouseholdSettings } from "../server";

/** Alex admin et Sam membre du foyer des Martin. */
function household() {
  const t = createTestApp();
  const created = createHousehold(t.storage, t.clock, MARTIN);
  if (!created.ok) throw new Error(`Création du foyer impossible : ${created.reason}`);
  const sam = addMember(t, created.memberId, { name: "Sam", tint: 2 });
  return { t, alexId: created.memberId, samId: sam.memberId };
}

test("le foyer expose 21 h – 8 h et la validation par tout autre membre par défaut", () => {
  const { t, alexId } = household();

  expect(getMe(t.storage, alexId)?.household).toEqual({
    name: "La maison des Martin",
    timeZone: "Europe/Paris",
    quietHours: { startHour: 21, endHour: 8 },
    validationRule: "any_other_member",
  });
});

test("un admin change les heures calmes et la règle de validation, le foyer les voit aussitôt", () => {
  const { t, alexId, samId } = household();

  const updated = updateHouseholdSettings(t.storage, alexId, {
    quietHours: { startHour: 22, endHour: 7 },
    validationRule: "admins",
  });

  expect(updated).toEqual({
    ok: true,
    settings: { quietHours: { startHour: 22, endHour: 7 }, validationRule: "admins" },
  });
  expect(getMe(t.storage, samId)?.household).toEqual({
    name: "La maison des Martin",
    timeZone: "Europe/Paris",
    quietHours: { startHour: 22, endHour: 7 },
    validationRule: "admins",
  });
});

test("un membre non admin ne change pas les réglages du foyer", () => {
  const { t, alexId, samId } = household();

  const refused = updateHouseholdSettings(t.storage, samId, {
    quietHours: { startHour: 22, endHour: 7 },
    validationRule: "admins",
  });

  expect(refused).toEqual({ ok: false, reason: "forbidden" });
  expect(getMe(t.storage, alexId)?.household.quietHours).toEqual({ startHour: 21, endHour: 8 });
  expect(getMe(t.storage, alexId)?.household.validationRule).toBe("any_other_member");
});

test("des heures identiques ou une règle inconnue sont refusées sans rien écrire", () => {
  const { t, alexId } = household();

  expect(
    updateHouseholdSettings(t.storage, alexId, {
      quietHours: { startHour: 8, endHour: 8 },
      validationRule: "admins",
    }),
  ).toEqual({ ok: false, reason: "invalid_quiet_hours" });
  expect(
    updateHouseholdSettings(t.storage, alexId, {
      quietHours: { startHour: 22, endHour: 7 },
      validationRule: "owner" as never,
    }),
  ).toEqual({ ok: false, reason: "invalid_validation_rule" });
  expect(getMe(t.storage, alexId)?.household.quietHours).toEqual({ startHour: 21, endHour: 8 });
});

test("un membre inconnu ne change aucun réglage", () => {
  const { t } = household();

  expect(
    updateHouseholdSettings(t.storage, crypto.randomUUID(), {
      quietHours: { startHour: 22, endHour: 7 },
      validationRule: "admins",
    }),
  ).toEqual({ ok: false, reason: "not_found" });
});
