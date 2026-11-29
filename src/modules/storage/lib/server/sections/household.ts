import { and, eq, ne } from "drizzle-orm";
import type { Role, Theme, Tint } from "../../../../household";
import type { Db } from "../database";
import { households, members, passkeys } from "../schema";

export type NewPasskey = {
  readonly id: string;
  readonly publicKey: Uint8Array;
  readonly counter: number;
  readonly transports: readonly string[];
  readonly deviceName: string;
};

export type NewHousehold = {
  readonly householdId: string;
  readonly name: string;
  readonly timeZone: string;
  readonly admin: {
    readonly id: string;
    readonly name: string;
    readonly tint: Tint;
    readonly avatar?: string | undefined;
  };
  /** Absente pour le seed, qui crée le foyer sans cérémonie WebAuthn. */
  readonly passkey?: NewPasskey | undefined;
  readonly now: Temporal.Instant;
};

export type CreatedHousehold =
  | { readonly ok: true; readonly householdId: string; readonly memberId: string }
  | { readonly ok: false; readonly reason: "household_exists" };

export type StoredMember = {
  readonly id: string;
  readonly householdId: string;
  readonly name: string;
  readonly role: Role;
  readonly tint: Tint;
  /** Emoji de la grille d'avatars ; `undefined` : initiales. */
  readonly avatar: string | undefined;
  readonly theme: Theme;
};

export type NewMember = {
  readonly id: string;
  readonly householdId: string;
  readonly name: string;
  readonly role: Role;
  readonly tint: Tint;
  readonly passkey?: NewPasskey | undefined;
  readonly now: Temporal.Instant;
};

/** Champs du profil à changer ; ceux qui manquent restent tels quels. */
export type MemberPatch = {
  readonly name?: string;
  /** `null` : retour aux initiales. */
  readonly avatar?: string | null;
  readonly tint?: Tint;
  readonly theme?: Theme;
};

export type UpdatedMember =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "not_found" | "tint_taken" };

export type StoredHousehold = {
  readonly id: string;
  readonly name: string;
  readonly timeZone: string;
};

export type HouseholdSection = {
  /** `true` dès qu'un foyer existe : l'instance n'est plus vide (ADR 0011). */
  readonly hasHousehold: () => boolean;
  /**
   * Crée le foyer, son admin (et sa passkey) en une transaction qui prend le verrou d'écriture
   * avant de lire : deux créations concurrentes ne peuvent pas réussir toutes les deux.
   */
  readonly createHousehold: (input: NewHousehold) => CreatedHousehold;
  readonly findMember: (
    memberId: string,
  ) => { readonly member: StoredMember; readonly household: StoredHousehold } | undefined;
  /** Les autres membres du foyer de ce membre (noms et teintes à éviter). */
  readonly listOtherMembers: (memberId: string) => readonly StoredMember[];
  /** Ajoute un membre à un foyer existant, avec sa passkey si elle est connue. */
  readonly addMember: (input: NewMember) => void;
  /**
   * Met à jour le profil. L'index unique (foyer, teinte) garantit qu'une teinte prise entre-temps
   * donne `tint_taken`, même si deux requêtes arrivent ensemble.
   */
  readonly updateMember: (memberId: string, patch: MemberPatch) => UpdatedMember;
  /** Les membres actifs du foyer, du plus ancien au plus récent. */
  readonly listMembers: (householdId: string) => readonly StoredMember[];
};

const toTint = (value: number) => value as Tint;

export const toStoredMember = (row: typeof members.$inferSelect): StoredMember => ({
  id: row.id,
  householdId: row.householdId,
  name: row.name,
  role: row.role,
  tint: toTint(row.tint),
  avatar: row.avatar ?? undefined,
  theme: row.theme,
});

const isUniqueViolation = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "SQLITE_CONSTRAINT_UNIQUE";

export function householdSection(db: Db): HouseholdSection {
  return {
    hasHousehold: () => db.select({ id: households.id }).from(households).limit(1).all().length > 0,

    createHousehold: (input) =>
      db.transaction(
        (tx): CreatedHousehold => {
          if (tx.select({ id: households.id }).from(households).limit(1).all().length > 0) {
            return { ok: false, reason: "household_exists" };
          }
          const createdAt = input.now.toString();
          tx.insert(households)
            .values({
              id: input.householdId,
              name: input.name,
              timeZone: input.timeZone,
              createdAt,
            })
            .run();
          tx.insert(members)
            .values({
              id: input.admin.id,
              householdId: input.householdId,
              name: input.admin.name,
              role: "admin",
              tint: input.admin.tint,
              avatar: input.admin.avatar ?? null,
              createdAt,
            })
            .run();
          if (input.passkey) {
            tx.insert(passkeys)
              .values({
                id: input.passkey.id,
                householdId: input.householdId,
                memberId: input.admin.id,
                publicKey: Buffer.from(input.passkey.publicKey).toString("base64url"),
                counter: input.passkey.counter,
                transports: JSON.stringify(input.passkey.transports),
                deviceName: input.passkey.deviceName,
                createdAt,
                lastUsedAt: null,
              })
              .run();
          }
          return { ok: true, householdId: input.householdId, memberId: input.admin.id };
        },
        { behavior: "immediate" },
      ),

    findMember: (memberId) => {
      const row = db
        .select({ member: members, household: households })
        .from(members)
        .innerJoin(households, eq(households.id, members.householdId))
        .where(eq(members.id, memberId))
        .get();
      if (!row) return undefined;
      return {
        member: toStoredMember(row.member),
        household: {
          id: row.household.id,
          name: row.household.name,
          timeZone: row.household.timeZone,
        },
      };
    },

    listOtherMembers: (memberId) => {
      const own = db
        .select({ householdId: members.householdId })
        .from(members)
        .where(eq(members.id, memberId))
        .get();
      if (!own) return [];
      return db
        .select()
        .from(members)
        .where(and(eq(members.householdId, own.householdId), ne(members.id, memberId)))
        .all()
        .map(toStoredMember);
    },

    addMember: (input) =>
      db.transaction((tx) => {
        const createdAt = input.now.toString();
        tx.insert(members)
          .values({
            id: input.id,
            householdId: input.householdId,
            name: input.name,
            role: input.role,
            tint: input.tint,
            createdAt,
          })
          .run();
        if (input.passkey) {
          tx.insert(passkeys)
            .values({
              id: input.passkey.id,
              householdId: input.householdId,
              memberId: input.id,
              publicKey: Buffer.from(input.passkey.publicKey).toString("base64url"),
              counter: input.passkey.counter,
              transports: JSON.stringify(input.passkey.transports),
              deviceName: input.passkey.deviceName,
              createdAt,
              lastUsedAt: null,
            })
            .run();
        }
      }),

    updateMember: (memberId, patch) => {
      const set = {
        ...(patch.name === undefined ? {} : { name: patch.name }),
        ...(patch.avatar === undefined ? {} : { avatar: patch.avatar }),
        ...(patch.tint === undefined ? {} : { tint: patch.tint }),
        ...(patch.theme === undefined ? {} : { theme: patch.theme }),
      };
      try {
        if (Object.keys(set).length === 0) {
          const exists = db
            .select({ id: members.id })
            .from(members)
            .where(eq(members.id, memberId))
            .get();
          return exists ? { ok: true } : { ok: false, reason: "not_found" };
        }
        const updated = db
          .update(members)
          .set(set)
          .where(eq(members.id, memberId))
          .returning()
          .get();
        return updated ? { ok: true } : { ok: false, reason: "not_found" };
      } catch (error) {
        if (isUniqueViolation(error)) return { ok: false, reason: "tint_taken" };
        throw error;
      }
    },
    listMembers: (householdId) =>
      db
        .select()
        .from(members)
        .where(eq(members.householdId, householdId))
        .orderBy(members.createdAt, members.tint)
        .all()
        .map(toStoredMember),
  };
}
