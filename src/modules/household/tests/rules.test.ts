import { expect, test } from "bun:test";
import {
  firstFreeTint,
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

test("un nom de membre déjà pris par un membre actif est refusé sans tenir compte de la casse", () => {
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
