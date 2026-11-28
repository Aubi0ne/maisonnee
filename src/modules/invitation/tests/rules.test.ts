import { expect, test } from "bun:test";
import { AVATAR_EMOJIS, HOUSEHOLD_CAPACITY, householdIsFull } from "../../household";
import {
  INVITATION_TTL_DAYS,
  invitationExpiresAt,
  invitationState,
  remainingWholeDays,
  validateInvitationLabel,
} from "../index";

const CREATED = Temporal.Instant.from("2026-11-24T08:00:00Z");
const pending = { createdAt: CREATED };

/** Des instants autour de la création : avant, pile à l'expiration, juste après, bien après. */
const instants = [
  CREATED,
  CREATED.add({ hours: 1 }),
  CREATED.add({ hours: 7 * 24 - 1 }),
  CREATED.add({ hours: 7 * 24 }),
  CREATED.add({ hours: 7 * 24 }).add({ nanoseconds: 1 }),
  CREATED.add({ hours: 8 * 24 }),
  CREATED.add({ hours: 365 * 24 }),
];

test("une invitation expire 7 jours après sa création", () => {
  expect(INVITATION_TTL_DAYS).toBe(7);
  expect(invitationExpiresAt(CREATED).toString()).toBe("2026-12-01T08:00:00Z");
});

test("une invitation est en attente jusqu'à 7 jours inclus, puis expirée", () => {
  expect(invitationState(pending, CREATED)).toBe("pending");
  expect(invitationState(pending, CREATED.add({ hours: 7 * 24 }))).toBe("pending");
  expect(invitationState(pending, CREATED.add({ hours: 7 * 24 }).add({ nanoseconds: 1 }))).toBe(
    "expired",
  );
});

test("une invitation utilisée reste utilisée, même après expiration", () => {
  for (const now of instants) {
    expect(invitationState({ createdAt: CREATED, usedAt: CREATED.add({ hours: 1 }) }, now)).toBe(
      "used",
    );
  }
});

test("une invitation révoquée reste révoquée, même après expiration", () => {
  for (const now of instants) {
    expect(invitationState({ createdAt: CREATED, revokedAt: CREATED.add({ hours: 1 }) }, now)).toBe(
      "revoked",
    );
  }
});

test("une invitation utilisée puis révoquée (ou l'inverse) reste utilisée", () => {
  const both = { createdAt: CREATED, usedAt: CREATED, revokedAt: CREATED };

  expect(invitationState(both, CREATED)).toBe("used");
});

test("seule une invitation ni utilisée ni révoquée ni expirée est en attente", () => {
  for (const now of instants) {
    const expected = Temporal.Instant.compare(now, invitationExpiresAt(CREATED)) > 0;
    expect(invitationState(pending, now)).toBe(expected ? "expired" : "pending");
  }
});

test("le foyer est complet quand membres actifs et invitations en attente atteignent 8", () => {
  expect(HOUSEHOLD_CAPACITY).toBe(8);
  for (let members = 0; members <= 10; members += 1) {
    for (let invitations = 0; invitations <= 10; invitations += 1) {
      expect(householdIsFull(members, invitations)).toBe(members + invitations >= 8);
    }
  }
});

test("la grille d'avatars contient une trentaine d'emojis distincts, dont 🦊 et 🐼", () => {
  expect(AVATAR_EMOJIS.length).toBeGreaterThanOrEqual(28);
  expect(AVATAR_EMOJIS.length).toBeLessThanOrEqual(32);
  expect(new Set(AVATAR_EMOJIS).size).toBe(AVATAR_EMOJIS.length);
  expect(AVATAR_EMOJIS).toContain("🦊");
  expect(AVATAR_EMOJIS).toContain("🐼");
});

test("le « Pour qui ? » est optionnel, rogné, et limité à 30 caractères", () => {
  expect(validateInvitationLabel(undefined)).toEqual({ ok: true, label: undefined });
  expect(validateInvitationLabel("   ")).toEqual({ ok: true, label: undefined });
  expect(validateInvitationLabel("  Camille ")).toEqual({ ok: true, label: "Camille" });
  expect(validateInvitationLabel("a".repeat(30))).toEqual({ ok: true, label: "a".repeat(30) });
  expect(validateInvitationLabel("a".repeat(31))).toEqual({ ok: false, reason: "too_long" });
});

test("les jours restants avant expiration sont des jours entiers, jamais négatifs", () => {
  const expiresAt = invitationExpiresAt(CREATED);

  expect(remainingWholeDays(expiresAt, CREATED)).toBe(7);
  expect(remainingWholeDays(expiresAt, CREATED.add({ hours: 24 }))).toBe(6);
  expect(remainingWholeDays(expiresAt, CREATED.add({ hours: 6 * 24 + 1 }))).toBe(0);
  expect(remainingWholeDays(expiresAt, expiresAt)).toBe(0);
  expect(remainingWholeDays(expiresAt, expiresAt.add({ hours: 5 }))).toBe(0);
});
