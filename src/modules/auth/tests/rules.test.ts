import { expect, test } from "bun:test";
import {
  challengeExpiresAt,
  deviceName,
  relativeTime,
  nextSessionExpiry,
  sessionIsValid,
  SESSION_TTL,
} from "../index";

const now = Temporal.Instant.from("2026-11-24T08:00:00Z");

test("le nom d'appareil se déduit de l'user-agent : « système · navigateur »", () => {
  expect(
    deviceName(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    ),
  ).toBe("iPhone · Safari");
  expect(
    deviceName(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1",
    ),
  ).toBe("iPhone · Chrome");
  expect(
    deviceName(
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
    ),
  ).toBe("Android · Chrome");
  expect(
    deviceName(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
    ),
  ).toBe("Mac · Safari");
  expect(
    deviceName(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0",
    ),
  ).toBe("Windows · Edge");
  expect(deviceName("Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0")).toBe(
    "Linux · Firefox",
  );
});

test("un user-agent absent ou inconnu donne un nom d'appareil neutre", () => {
  expect(deviceName(undefined)).toBe("Appareil");
  expect(deviceName("curl/8.0")).toBe("Appareil");
});

test("une session est valide jusqu'à son expiration", () => {
  const expiresAt = now.add({ hours: 1 });

  expect(sessionIsValid({ expiresAt }, now)).toBe(true);
  expect(sessionIsValid({ expiresAt }, expiresAt)).toBe(false);
  expect(sessionIsValid({ expiresAt }, expiresAt.add({ seconds: 1 }))).toBe(false);
});

test("une session n'est prolongée qu'une fois par 24 h d'usage", () => {
  const session = { extendedAt: now, expiresAt: now.add(SESSION_TTL) };

  expect(nextSessionExpiry(session, now.add({ hours: 23, minutes: 59 }))).toBeUndefined();
  const later = now.add({ hours: 24 });
  expect(nextSessionExpiry(session, later)?.toString()).toBe(later.add(SESSION_TTL).toString());
});

test("un challenge expire au bout de 5 minutes", () => {
  expect(challengeExpiresAt(now).toString()).toBe("2026-11-24T08:05:00Z");
});

test("une date relative se dit en français, d'« à l'instant » à « il y a N mois »", () => {
  const minutes = 60;
  const hours = 60 * minutes;
  const days = 24 * hours;
  expect(relativeTime(0)).toBe("à l’instant");
  expect(relativeTime(5 * minutes)).toBe("il y a 5 minutes");
  expect(relativeTime(3 * hours)).toBe("il y a 3 heures");
  expect(relativeTime(days)).toBe("hier");
  expect(relativeTime(12 * days)).toBe("il y a 12 jours");
  expect(relativeTime(90 * days)).toBe("il y a 3 mois");
});
