import { expect, test } from "bun:test";
import { proposedTimeZone, searchTimeZones } from "../timeZones";

const zones = [
  "Africa/Sao_Tome",
  "America/New_York",
  "America/Sao_Paulo",
  "Europe/Paris",
  "Europe/Zurich",
];

test("searchTimeZones : trouve un fuseau par le nom de sa ville", () => {
  expect(searchTimeZones(zones, "paris")).toEqual(["Europe/Paris"]);
});

test("searchTimeZones : ignore la casse et les accents, de la requête comme du fuseau", () => {
  expect(searchTimeZones(zones, "PARIS")).toEqual(["Europe/Paris"]);
  expect(searchTimeZones(zones, "São Paulo")).toEqual(["America/Sao_Paulo"]);
  expect(searchTimeZones(["America/Bogotá"], "bogota")).toEqual(["America/Bogotá"]);
});

test("searchTimeZones : un début de nom de ville suffit, les villes qui commencent par la requête d'abord", () => {
  expect(searchTimeZones(zones, "sao")).toEqual(["Africa/Sao_Tome", "America/Sao_Paulo"]);
  expect(searchTimeZones(zones, "york")).toEqual(["America/New_York"]);
  expect(searchTimeZones(["Europe/Zaparis", "Europe/Paris"], "paris")).toEqual([
    "Europe/Paris",
    "Europe/Zaparis",
  ]);
});

test("searchTimeZones : la région filtre aussi", () => {
  expect(searchTimeZones(zones, "america")).toEqual(["America/New_York", "America/Sao_Paulo"]);
  expect(searchTimeZones(zones, "europe z")).toEqual(["Europe/Zurich"]);
});

test("searchTimeZones : une requête vide rend toute la liste, une requête sans résultat une liste vide", () => {
  expect(searchTimeZones(zones, "  ")).toEqual(zones);
  expect(searchTimeZones(zones, "atlantide")).toEqual([]);
});

test("proposedTimeZone : propose le fuseau de l'appareil s'il est dans la liste", () => {
  expect(proposedTimeZone(zones, "America/New_York")).toBe("America/New_York");
});

test("proposedTimeZone : retombe sur Europe/Paris si l'appareil n'en donne pas ou un fuseau hors liste", () => {
  expect(proposedTimeZone(zones, undefined)).toBe("Europe/Paris");
  expect(proposedTimeZone(zones, "")).toBe("Europe/Paris");
  expect(proposedTimeZone(zones, "Asia/Calcutta")).toBe("Europe/Paris");
});
