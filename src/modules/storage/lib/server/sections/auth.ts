import { and, eq, lte } from "drizzle-orm";
import type { Db } from "../database";
import { challenges, members, passkeys, sessions } from "../schema";

export type ChallengeKind = "registration" | "authentication";

export type StoredPasskey = {
  readonly id: string;
  readonly memberId: string;
  readonly publicKey: Uint8Array<ArrayBuffer>;
  readonly counter: number;
  readonly transports: readonly string[];
  readonly deviceName: string;
};

export type StoredSession = {
  readonly memberId: string;
  readonly extendedAt: Temporal.Instant;
  readonly expiresAt: Temporal.Instant;
};

export type AuthSection = {
  /** Enregistre un challenge ; purge au passage ceux qui ont expiré. */
  readonly saveChallenge: (input: {
    readonly id: string;
    readonly kind: ChallengeKind;
    readonly challenge: string;
    readonly payload?: string | undefined;
    readonly expiresAt: Temporal.Instant;
    readonly now: Temporal.Instant;
  }) => void;
  /** Usage unique : le challenge est supprimé qu'il soit valide ou expiré. */
  readonly consumeChallenge: (
    id: string,
    kind: ChallengeKind,
    now: Temporal.Instant,
  ) => { readonly challenge: string; readonly payload: string | undefined } | undefined;
  readonly findPasskey: (credentialId: string) => StoredPasskey | undefined;
  readonly recordPasskeyUse: (credentialId: string, counter: number, now: Temporal.Instant) => void;
  readonly createSession: (input: {
    readonly tokenHash: string;
    readonly memberId: string;
    readonly now: Temporal.Instant;
    readonly expiresAt: Temporal.Instant;
  }) => void;
  readonly findSession: (tokenHash: string) => StoredSession | undefined;
  readonly extendSession: (
    tokenHash: string,
    now: Temporal.Instant,
    expiresAt: Temporal.Instant,
  ) => void;
  /** Supprime cette seule session. */
  readonly deleteSession: (tokenHash: string) => void;
};

export function authSection(db: Db): AuthSection {
  return {
    saveChallenge: (input) => {
      db.delete(challenges).where(lte(challenges.expiresAt, input.now.toString())).run();
      db.insert(challenges)
        .values({
          id: input.id,
          kind: input.kind,
          challenge: input.challenge,
          payload: input.payload ?? null,
          expiresAt: input.expiresAt.toString(),
        })
        .run();
    },

    consumeChallenge: (id, kind, now) => {
      const row = db
        .delete(challenges)
        .where(and(eq(challenges.id, id), eq(challenges.kind, kind)))
        .returning()
        .get();
      if (!row || Temporal.Instant.compare(Temporal.Instant.from(row.expiresAt), now) <= 0) {
        return undefined;
      }
      return { challenge: row.challenge, payload: row.payload ?? undefined };
    },

    findPasskey: (credentialId) => {
      const row = db.select().from(passkeys).where(eq(passkeys.id, credentialId)).get();
      if (!row) return undefined;
      return {
        id: row.id,
        memberId: row.memberId,
        publicKey: new Uint8Array(Buffer.from(row.publicKey, "base64url")),
        counter: row.counter,
        transports: JSON.parse(row.transports) as string[],
        deviceName: row.deviceName,
      };
    },

    recordPasskeyUse: (credentialId, counter, now) => {
      db.update(passkeys)
        .set({ counter, lastUsedAt: now.toString() })
        .where(eq(passkeys.id, credentialId))
        .run();
    },

    createSession: (input) => {
      const member = db
        .select({ householdId: members.householdId })
        .from(members)
        .where(eq(members.id, input.memberId))
        .get();
      if (!member) throw new Error(`Membre introuvable : ${input.memberId}`);
      db.insert(sessions)
        .values({
          tokenHash: input.tokenHash,
          householdId: member.householdId,
          memberId: input.memberId,
          createdAt: input.now.toString(),
          extendedAt: input.now.toString(),
          expiresAt: input.expiresAt.toString(),
        })
        .run();
    },

    findSession: (tokenHash) => {
      const row = db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).get();
      if (!row) return undefined;
      return {
        memberId: row.memberId,
        extendedAt: Temporal.Instant.from(row.extendedAt),
        expiresAt: Temporal.Instant.from(row.expiresAt),
      };
    },

    extendSession: (tokenHash, now, expiresAt) => {
      db.update(sessions)
        .set({ extendedAt: now.toString(), expiresAt: expiresAt.toString() })
        .where(eq(sessions.tokenHash, tokenHash))
        .run();
    },

    deleteSession: (tokenHash) => {
      db.delete(sessions).where(eq(sessions.tokenHash, tokenHash)).run();
    },
  };
}
