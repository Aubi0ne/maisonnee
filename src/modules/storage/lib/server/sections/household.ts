import { eq } from "drizzle-orm";
import type { Role, Tint } from "../../../../household";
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
  readonly admin: { readonly id: string; readonly name: string; readonly tint: Tint };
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
};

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
  /** Noms des membres actifs du foyer (pour l'unicité des noms). */
  readonly activeMemberNames: (householdId: string) => readonly string[];
  readonly usedTints: (householdId: string) => readonly Tint[];
};

const toTint = (value: number) => value as Tint;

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
        member: {
          id: row.member.id,
          householdId: row.member.householdId,
          name: row.member.name,
          role: row.member.role,
          tint: toTint(row.member.tint),
        },
        household: {
          id: row.household.id,
          name: row.household.name,
          timeZone: row.household.timeZone,
        },
      };
    },

    activeMemberNames: (householdId) =>
      db
        .select({ name: members.name })
        .from(members)
        .where(eq(members.householdId, householdId))
        .all()
        .map((row) => row.name),

    usedTints: (householdId) =>
      db
        .select({ tint: members.tint })
        .from(members)
        .where(eq(members.householdId, householdId))
        .all()
        .map((row) => toTint(row.tint)),
  };
}
