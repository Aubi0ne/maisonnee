import { expect, test } from "bun:test";
import {
  AVATAR_EMOJIS,
  availableTints,
  firstFreeTint,
  UpdateProfileInput,
  validateHouseholdName,
  validateMemberName,
  validateTimeZone,
} from "../index";

test("un nom de membre est rogné et accepté de 1 à 30 caractères", () => {
  expect(validateMemberName("  Alex  ", [])).toEqual({ ok: true, name: "Alex" });
  expect(validateMemberName("a".repeat(30), [])).toEqual({ ok: true, name: "a".repeat(30) });
});

test("un nom de membre vide ou de plus de 30 caractères est refusé", () => {
  expect(validateMemberName("   ", [])).toEqual({ ok: false, reason: "empty" });
  expect(validateMemberName("a".repeat(31), [])).toEqual({ ok: false, reason: "too_long" });
  expect(validateMemberName(` ${"a".repeat(30)} `, [])).toEqual({ ok: true, name: "a".repeat(30) });
});

test("un nom de membre déjà pris par un membre actif est refusé sans distinguer la casse", () => {
  expect(validateMemberName("alex", ["Sam", "Alex"])).toEqual({ ok: false, reason: "taken" });
  expect(validateMemberName(" ÉLODIE ", ["élodie"])).toEqual({ ok: false, reason: "taken" });
  expect(validateMemberName("Alexandre", ["Alex"])).toEqual({ ok: true, name: "Alexandre" });
});

test("la première teinte libre de 1 à 8 est attribuée", () => {
  expect(firstFreeTint([])).toBe(1);
  expect(firstFreeTint([1, 2, 4])).toBe(3);
  expect(firstFreeTint([2, 3])).toBe(1);
  expect(firstFreeTint([1, 2, 3, 4, 5, 6, 7])).toBe(8);
});

test("aucune teinte n'est attribuée quand les 8 sont prises", () => {
  expect(firstFreeTint([1, 2, 3, 4, 5, 6, 7, 8])).toBeUndefined();
});

test("un nom de foyer est rogné et doit contenir de 1 à 60 caractères", () => {
  expect(validateHouseholdName("  La maison des Martin ")).toEqual({
    ok: true,
    name: "La maison des Martin",
  });
  expect(validateHouseholdName("  ")).toEqual({ ok: false, reason: "empty" });
  expect(validateHouseholdName("a".repeat(61))).toEqual({ ok: false, reason: "too_long" });
});

test("un fuseau doit être un identifiant IANA connu", () => {
  expect(validateTimeZone("Europe/Paris")).toBe(true);
  expect(validateTimeZone("Mars/Olympus")).toBe(false);
  expect(validateTimeZone("")).toBe(false);
});

test("le sélecteur de teinte propose la teinte actuelle et les teintes libres, pas celles des autres", () => {
  expect(availableTints([2, 3], 1)).toEqual([1, 4, 5, 6, 7, 8]);
  expect(availableTints([1, 2, 3, 4, 5, 6, 7], 8)).toEqual([8]);
  expect(availableTints([], 5)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
});

test("la grille d'emojis de l'avatar est fixe, sans doublon", () => {
  expect(AVATAR_EMOJIS.length).toBeGreaterThanOrEqual(16);
  expect(new Set(AVATAR_EMOJIS).size).toBe(AVATAR_EMOJIS.length);
});

test("une mise à jour du profil accepte un nom, un avatar, une teinte et un thème valides", () => {
  const parsed = UpdateProfileInput.safeParse({
    name: "Alexandre",
    avatar: { kind: "emoji", emoji: AVATAR_EMOJIS[0] },
    tint: 3,
    theme: "dark",
  });

  expect(parsed.success).toBe(true);
  expect(UpdateProfileInput.safeParse({}).success).toBe(true);
  expect(UpdateProfileInput.safeParse({ avatar: { kind: "initials" } }).success).toBe(true);
});

test("une mise à jour du profil refuse un emoji hors grille, une teinte hors 1-8 et un thème inconnu", () => {
  for (const invalid of [
    { avatar: { kind: "emoji", emoji: "💩" } },
    { tint: 9 },
    { tint: 0 },
    { theme: "sepia" },
    { role: "admin" },
  ]) {
    expect(UpdateProfileInput.safeParse(invalid).success).toBe(false);
  }
});
