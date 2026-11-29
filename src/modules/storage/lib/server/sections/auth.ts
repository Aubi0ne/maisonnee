import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";
import type { Db } from "../database";
import { challenges, members, passkeys, sessions } from "../schema";

/**
 * `registration` : création du foyer ou adhésion ; `recovery` : passkey d'un lien de récupération ;
 * `add_passkey` : nouvelle passkey d'un membre connecté. Un challenge ne sert qu'à sa cérémonie.
 */
export type ChallengeKind = "registration" | "recovery" | "add_passkey" | "authentication";

export type StoredPasskey = {
  readonly id: string;
  readonly memberId: string;
  readonly publicKey: Uint8Array<ArrayBuffer>;
  readonly counter: number;
  readonly transports: readonly string[];
  readonly deviceName: string;
};

/** Une passkey telle que l'écran du profil la liste (sans clé ni compteur). */
export type PasskeySummary = {
  readonly id: string;
  readonly deviceName: string;
  readonly createdAt: Temporal.Instant;
  readonly lastUsedAt: Temporal.Instant | undefined;
};

export type NewMemberPasskey = {
  readonly id: string;
  readonly memberId: string;
  readonly publicKey: Uint8Array;
  readonly counter: number;
  readonly transports: readonly string[];
  readonly deviceName: string;
  readonly now: Temporal.Instant;
};

export type AddedPasskey =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "not_found" | "exists" };

export type DeletedPasskey =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "not_found" | "last" };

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
  /** Les passkeys du membre, de la plus ancienne à la plus récente. */
  readonly listPasskeys: (memberId: string) => readonly PasskeySummary[];
  readonly addPasskey: (input: NewMemberPasskey) => AddedPasskey;
  /**
   * Supprime la passkey de ce membre, jamais la dernière : `not_found` si elle n'existe pas ou
   * appartient à un autre membre, `last` s'il ne lui en reste qu'une.
   */
  readonly deletePasskey: (memberId: string, credentialId: string) => DeletedPasskey;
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

    listPasskeys: (memberId) =>
      db
        .select()
        .from(passkeys)
        .where(eq(passkeys.memberId, memberId))
        // `rowid` = ordre d'insertion : départage deux passkeys ajoutées à la même seconde.
        .orderBy(asc(passkeys.createdAt), asc(sql`rowid`))
        .all()
        .map((row) => ({
          id: row.id,
          deviceName: row.deviceName,
          createdAt: Temporal.Instant.from(row.createdAt),
          lastUsedAt: row.lastUsedAt ? Temporal.Instant.from(row.lastUsedAt) : undefined,
        })),

    addPasskey: (input) =>
      db.transaction(
        (tx): AddedPasskey => {
          const member = tx
            .select({ householdId: members.householdId })
            .from(members)
            .where(and(eq(members.id, input.memberId), isNull(members.removedAt)))
            .get();
          if (!member) return { ok: false, reason: "not_found" };
          if (
            tx.select({ id: passkeys.id }).from(passkeys).where(eq(passkeys.id, input.id)).get()
          ) {
            return { ok: false, reason: "exists" };
          }
          tx.insert(passkeys)
            .values({
              id: input.id,
              householdId: member.householdId,
              memberId: input.memberId,
              publicKey: Buffer.from(input.publicKey).toString("base64url"),
              counter: input.counter,
              transports: JSON.stringify(input.transports),
              deviceName: input.deviceName,
              createdAt: input.now.toString(),
              lastUsedAt: null,
            })
            .run();
          return { ok: true };
        },
        { behavior: "immediate" },
      ),

    deletePasskey: (memberId, credentialId) =>
      db.transaction(
        (tx): DeletedPasskey => {
          const owned = tx
            .select({ id: passkeys.id })
            .from(passkeys)
            .where(eq(passkeys.memberId, memberId))
            .all();
          if (!owned.some((row) => row.id === credentialId)) {
            return { ok: false, reason: "not_found" };
          }
          if (owned.length <= 1) return { ok: false, reason: "last" };
          tx.delete(passkeys).where(eq(passkeys.id, credentialId)).run();
          return { ok: true };
        },
        { behavior: "immediate" },
      ),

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
        .where(and(eq(members.id, input.memberId), isNull(members.removedAt)))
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
