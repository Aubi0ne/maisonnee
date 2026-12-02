import { expect, test } from "bun:test";
import { property, assert, string } from "fast-check";
import {
  describeDelay,
  describeDueDate,
  describeSchedule,
  formatActivityTime,
  isFinished,
  matchesTaskSearch,
  statusGroupOf,
} from "../index";

const TODAY = Temporal.PlainDate.from("2026-11-24");
const PARIS = "Europe/Paris";
const at = (iso: string) => Temporal.Instant.from(iso);

test("la recherche ignore la casse et les accents", () => {
  expect(matchesTaskSearch("Réparer le vélo", "VELO")).toBe(true);
  expect(matchesTaskSearch("Réparer le vélo", "réparer")).toBe(true);
  expect(matchesTaskSearch("Lessive", "  lESS ")).toBe(true);
  expect(matchesTaskSearch("Poubelle jaune", "vélo")).toBe(false);
});

test("une recherche vide garde toutes les tâches", () => {
  assert(property(string(), (title) => matchesTaskSearch(title, "   ")));
});

test("le regroupement par statut suit l'état dérivé : en retard, à faire, à jour", () => {
  expect(statusGroupOf({ isDue: true, isOverdue: true })).toBe("late");
  expect(statusGroupOf({ isDue: true, isOverdue: false })).toBe("todo");
  expect(statusGroupOf({ isDue: false, isOverdue: false })).toBe("upToDate");
});

test("seule une ponctuelle validée (non annulée) est terminée", () => {
  expect(isFinished({ kind: "once", lastCompletion: { id: "c" } })).toBe(true);
  expect(isFinished({ kind: "once", lastCompletion: null })).toBe(false);
  expect(isFinished({ kind: "recurring", lastCompletion: { id: "c" } })).toBe(false);
});

test("l'activité est horodatée dans le fuseau du foyer, relative au jour courant", () => {
  expect(formatActivityTime(at("2026-11-24T12:20:00Z"), TODAY, PARIS)).toBe("Aujourd’hui 13:20");
  // 23:30 UTC le 23 = 00:30 le 24 à Paris : aujourd'hui pour le foyer.
  expect(formatActivityTime(at("2026-11-23T23:30:00Z"), TODAY, PARIS)).toBe("Aujourd’hui 00:30");
  expect(formatActivityTime(at("2026-11-23T07:05:00Z"), TODAY, PARIS)).toBe("Hier 08:05");
  expect(formatActivityTime(at("2026-11-22T09:00:00Z"), TODAY, PARIS)).toBe("Dim. 22 nov. 10:00");
  expect(formatActivityTime(at("2025-12-31T09:00:00Z"), TODAY, PARIS)).toBe(
    "Mer. 31 déc. 2025 10:00",
  );
});

test("la règle se lit en clair : rythme, délai max et échéance", () => {
  expect(describeSchedule({ kind: "weekdays", weekdays: [7, 3] })).toBe("Mer. · Dim.");
  expect(describeSchedule({ kind: "weekdays", weekdays: [1, 2, 3, 4, 5, 6, 7] })).toBe(
    "Tous les jours",
  );
  expect(describeSchedule({ kind: "interval", days: 1 })).toBe("Tous les jours");
  expect(describeSchedule({ kind: "interval", days: 14 })).toBe("Tous les 14 jours");
  expect(describeDelay(1)).toBe("1 jour");
  expect(describeDelay(4)).toBe("4 jours");
  expect(describeDueDate(Temporal.PlainDate.from("2026-11-24"), TODAY)).toBe("Mar. 24 nov.");
  expect(describeDueDate(Temporal.PlainDate.from("2027-01-04"), TODAY)).toBe("Lun. 4 janv. 2027");
});
