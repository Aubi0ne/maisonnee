import { expect, test } from "bun:test";
import { assert, constantFrom, integer, property, record } from "fast-check";
import {
  DEFAULT_HOUSEHOLD_SETTINGS,
  quietHoursAt,
  validateHouseholdSettings,
  type QuietHours,
} from "../index";

const paris = "Europe/Paris";
const at = (iso: string) => Temporal.Instant.from(iso);

/** « 2026-11-24 21:00 » dans le fuseau donné, pour des messages d'échec lisibles. */
const pad = (value: number) => String(value).padStart(2, "0");

const local = (instant: Temporal.Instant, timeZone = paris): string => {
  const zoned = instant.toZonedDateTimeISO(timeZone);
  return `${zoned.toPlainDate()} ${pad(zoned.hour)}:${pad(zoned.minute)}`;
};

test("le foyer démarre à 21 h – 8 h et laisse tout autre membre valider", () => {
  expect(DEFAULT_HOUSEHOLD_SETTINGS).toEqual({
    quietHours: { startHour: 21, endHour: 8 },
    validationRule: "any_other_member",
  });
});

test("la plage par défaut passe minuit : 21 h–8 h, bornes incluses au début et exclues à la fin", () => {
  // 20:59 puis 21:00 à Paris (UTC+1 le 24 novembre).
  expect(
    quietHoursAt(at("2026-11-24T19:59:00Z"), paris, DEFAULT_HOUSEHOLD_SETTINGS.quietHours),
  ).toEqual({ active: false });
  const start = quietHoursAt(
    at("2026-11-24T20:00:00Z"),
    paris,
    DEFAULT_HOUSEHOLD_SETTINGS.quietHours,
  );
  expect(start.active).toBe(true);
  expect(start.active && local(start.endsAt)).toBe("2026-11-25 08:00");

  // 23:30 : même fin, le lendemain matin.
  const midnight = quietHoursAt(
    at("2026-11-24T22:30:00Z"),
    paris,
    DEFAULT_HOUSEHOLD_SETTINGS.quietHours,
  );
  expect(midnight.active && local(midnight.endsAt)).toBe("2026-11-25 08:00");

  // 07:59 encore calme, 08:00 plus calme.
  const dawn = quietHoursAt(
    at("2026-11-25T06:59:00Z"),
    paris,
    DEFAULT_HOUSEHOLD_SETTINGS.quietHours,
  );
  expect(dawn.active && local(dawn.endsAt)).toBe("2026-11-25 08:00");
  expect(
    quietHoursAt(at("2026-11-25T07:00:00Z"), paris, DEFAULT_HOUSEHOLD_SETTINGS.quietHours),
  ).toEqual({ active: false });
});

test("une plage sans passage de minuit n'est active qu'entre ses deux bornes", () => {
  const quietHours: QuietHours = { startHour: 13, endHour: 15 };

  expect(quietHoursAt(at("2026-11-24T11:59:00Z"), paris, quietHours)).toEqual({ active: false });
  const start = quietHoursAt(at("2026-11-24T12:00:00Z"), paris, quietHours);
  expect(start.active && local(start.endsAt)).toBe("2026-11-24 15:00");
  const end = quietHoursAt(at("2026-11-24T13:59:00Z"), paris, quietHours);
  expect(end.active && local(end.endsAt)).toBe("2026-11-24 15:00");
  expect(quietHoursAt(at("2026-11-24T14:00:00Z"), paris, quietHours)).toEqual({ active: false });
});

test("au passage à l'heure d'été, la fin des heures calmes suit l'heure locale", () => {
  // 29 mars 2026 : Paris passe de 02:00 à 03:00 (UTC+1 → UTC+2).
  const window = quietHoursAt(
    at("2026-03-28T23:30:00Z"),
    paris,
    DEFAULT_HOUSEHOLD_SETTINGS.quietHours,
  );

  expect(window.active).toBe(true);
  expect(window.active && window.endsAt.toString()).toBe("2026-03-29T06:00:00Z");
  expect(window.active && local(window.endsAt)).toBe("2026-03-29 08:00");
});

test("au passage à l'heure d'hiver, la fin des heures calmes suit l'heure locale", () => {
  // 25 octobre 2026 : Paris repasse de 03:00 à 02:00 (UTC+2 → UTC+1).
  const window = quietHoursAt(
    at("2026-10-24T22:30:00Z"),
    paris,
    DEFAULT_HOUSEHOLD_SETTINGS.quietHours,
  );

  expect(window.active).toBe(true);
  expect(window.active && window.endsAt.toString()).toBe("2026-10-25T07:00:00Z");
  expect(window.active && local(window.endsAt)).toBe("2026-10-25 08:00");
});

test("une fin qui tombe dans l'heure sautée se cale sur la fin de la transition", () => {
  // 21 h–2 h ; le 29 mars 2026, 02:00 n'existe pas à Paris : la plage finit à 03:00 locales.
  const window = quietHoursAt(at("2026-03-28T23:30:00Z"), paris, { startHour: 21, endHour: 2 });

  expect(window.active).toBe(true);
  expect(window.active && window.endsAt.toString()).toBe("2026-03-29T01:00:00Z");
  const before = window.active
    ? window.endsAt.subtract({ nanoseconds: 1 })
    : at("1970-01-01T00:00Z");
  expect(quietHoursAt(before, paris, { startHour: 21, endHour: 2 }).active).toBe(true);
});

test("une fin sautée qui laisse encore la plage active est repoussée au lendemain", () => {
  // 3 h–2 h : le 29 mars 2026 à 03:00 locales, la plage est encore active (3 ≥ 3) ; la borne
  // sautée ne peut donc pas la terminer, la vraie fin est le 30 mars à 02:00 locales.
  const window = quietHoursAt(at("2026-03-28T23:30:00Z"), paris, { startHour: 3, endHour: 2 });

  expect(window.active).toBe(true);
  expect(window.active && window.endsAt.toString()).toBe("2026-03-30T00:00:00Z");
  const before = window.active
    ? window.endsAt.subtract({ nanoseconds: 1 })
    : at("1970-01-01T00:00Z");
  expect(quietHoursAt(before, paris, { startHour: 3, endHour: 2 }).active).toBe(true);
});

test("les réglages valides sont normalisés, les heures hors 0–23 et une plage vide refusées", () => {
  expect(
    validateHouseholdSettings({
      quietHours: { startHour: 21, endHour: 8 },
      validationRule: "any_other_member",
    }),
  ).toEqual({
    ok: true,
    settings: { quietHours: { startHour: 21, endHour: 8 }, validationRule: "any_other_member" },
  });
  expect(
    validateHouseholdSettings({
      quietHours: { startHour: 12, endHour: 14 },
      validationRule: "admins",
    }).ok,
  ).toBe(true);

  for (const quietHours of [
    { startHour: 8, endHour: 8 },
    { startHour: -1, endHour: 8 },
    { startHour: 21, endHour: 24 },
    { startHour: 21.5, endHour: 8 },
  ]) {
    expect(validateHouseholdSettings({ quietHours, validationRule: "admins" })).toEqual({
      ok: false,
      reason: "invalid_quiet_hours",
    });
  }
  expect(
    validateHouseholdSettings({
      quietHours: { startHour: 21, endHour: 8 },
      validationRule: "owner" as never,
    }),
  ).toEqual({ ok: false, reason: "invalid_validation_rule" });
});

// --- Propriétés : plage qui passe minuit et changements d'heure ------------------------------

const ZONES = [
  "Europe/Paris",
  "America/New_York",
  "Australia/Sydney",
  "Asia/Kolkata",
  "UTC",
] as const;

const BASE = at("2024-01-01T00:00:00Z");
const hours = integer({ min: 0, max: 23 });
const quietHours = record({ startHour: hours, endHour: hours }).map(
  ({ startHour, endHour }): QuietHours =>
    startHour === endHour ? { startHour, endHour: (endHour + 1) % 24 } : { startHour, endHour },
);
const instant = integer({ min: 0, max: 5 * 365 * 24 * 3600 }).map((seconds) =>
  BASE.add({ seconds }),
);

const isInRange = (hour: number, { startHour, endHour }: QuietHours) =>
  startHour < endHour ? hour >= startHour && hour < endHour : hour >= startHour || hour < endHour;

// Autour du 29 mars 2026 à Paris, 02:00 n'existe pas : la propriété vérifie que la borne choisie
// termine bien la plage, même quand l'heure de fin sautée laisse encore la plage active (3 h–2 h).
const aroundSpringForward = integer({ min: -24 * 3600, max: 24 * 3600 }).map((seconds) =>
  at("2026-03-29T01:00:00Z").add({ seconds }),
);
const startHourExceptEnd = integer({ min: 0, max: 23 }).map((hour) => (hour === 2 ? 3 : hour));

test("autour de l'heure sautée, la fin choisie ne laisse jamais la plage active", () => {
  assert(
    property(aroundSpringForward, startHourExceptEnd, (moment, startHour) => {
      const range: QuietHours = { startHour, endHour: 2 };
      const window = quietHoursAt(moment, paris, range);
      if (!window.active) return true;
      const { endsAt } = window;
      const endHour = endsAt.toZonedDateTimeISO(paris).hour;
      if (endHour !== 2 && endHour !== 3) return false;
      return (
        !quietHoursAt(endsAt, paris, range).active &&
        quietHoursAt(endsAt.subtract({ nanoseconds: 1 }), paris, range).active
      );
    }),
  );
});

test("quelle que soit la plage et l'instant, l'état est celui de l'heure locale et la fin est cohérente", () => {
  assert(
    property(instant, constantFrom(...ZONES), quietHours, (moment, timeZone, range) => {
      const window = quietHoursAt(moment, timeZone, range);
      const localHour = moment.toZonedDateTimeISO(timeZone).hour;
      if (window.active !== isInRange(localHour, range)) return false;
      if (!window.active) return true;
      const { endsAt } = window;

      // La fin est dans le futur, à une heure pleine locale, et la plage s'arrête juste après.
      if (Temporal.Instant.compare(endsAt, moment) <= 0) return false;
      const end = endsAt.toZonedDateTimeISO(timeZone);
      if (end.minute !== 0 || end.second !== 0 || end.nanosecond !== 0) return false;
      if (Temporal.Instant.compare(endsAt, moment.add({ hours: 26 })) > 0) return false;
      const justBefore = endsAt.subtract({ nanoseconds: 1 });
      return (
        quietHoursAt(justBefore, timeZone, range).active &&
        !quietHoursAt(endsAt, timeZone, range).active
      );
    }),
  );
});
