import { and, eq, isNull } from "drizzle-orm";
import {
  firstFreeTint,
  householdIsFull,
  validateMemberName,
  type Tint,
} from "../../../../household";
import {
  invitationState,
  type InvitationFailure,
  type InvitationState,
} from "../../../../invitation";
import type { Db } from "../database";
import { households, invitations, members, passkeys } from "../schema";
import type { NewPasskey } from "./household";

export type StoredInvitation = {
  readonly id: string;
  readonly householdId: string;
  readonly createdBy: string;
  readonly label: string | undefined;
  readonly createdAt: Temporal.Instant;
};

export type NewInvitation = {
  readonly id: string;
  readonly householdId: string;
  readonly createdBy: string;
  /** SHA-256 (hex) du jeton : le jeton lui-même n'est jamais stocké. */
  readonly tokenHash: string;
  readonly label: string | undefined;
  readonly now: Temporal.Instant;
};

export type NewJoiningMember = {
  readonly tokenHash: string;
  readonly memberId: string;
  readonly name: string;
  readonly emoji?: string | undefined;
  readonly passkey?: NewPasskey | undefined;
  readonly now: Temporal.Instant;
};

export type JoinedHousehold =
  | { readonly ok: true; readonly householdId: string; readonly memberId: string }
  | {
      readonly ok: false;
      readonly reason: InvitationFailure | "invalid_member_name" | "name_taken" | "household_full";
    };

/** Une invitation retrouvée par son jeton, avec de quoi l'afficher à l'invité. */
export type FoundInvitation = {
  readonly invitation: StoredInvitation;
  readonly state: InvitationState;
  readonly household: { readonly id: string; readonly name: string };
  readonly invitedBy: { readonly name: string };
};

export type InvitationSection = {
  /**
   * Crée l'invitation si le foyer a encore de la place (membres actifs + invitations en attente
   * < 8), dans une transaction qui prend le verrou d'écriture avant de compter.
   */
  readonly createInvitation: (
    input: NewInvitation,
  ) => { readonly ok: true } | { readonly ok: false; readonly reason: "household_full" };
  /** Les invitations encore en attente à `now`, de la plus ancienne à la plus récente. */
  readonly listPendingInvitations: (
    householdId: string,
    now: Temporal.Instant,
  ) => readonly StoredInvitation[];
  /** `not_found` si elle n'existe pas dans ce foyer, `not_pending` si elle ne peut plus servir. */
  readonly revokeInvitation: (input: {
    readonly id: string;
    readonly householdId: string;
    readonly now: Temporal.Instant;
  }) =>
    | { readonly ok: true }
    | { readonly ok: false; readonly reason: "not_found" | "not_pending" };
  readonly findInvitationByToken: (
    tokenHash: string,
    now: Temporal.Instant,
  ) => FoundInvitation | undefined;
  /**
   * Fait entrer le nouveau membre : rôle membre, première teinte libre, passkey, et l'invitation
   * passe à « utilisée », le tout dans une transaction qui re-vérifie l'état de l'invitation et
   * l'unicité du nom après avoir pris le verrou : deux usages concurrents, un seul réussit.
   */
  readonly joinHousehold: (input: NewJoiningMember) => JoinedHousehold;
};

type Row = typeof invitations.$inferSelect;

const instantOrUndefined = (value: string | null) =>
  value === null ? undefined : Temporal.Instant.from(value);

const times = (row: Row) => ({
  createdAt: Temporal.Instant.from(row.createdAt),
  usedAt: instantOrUndefined(row.usedAt),
  revokedAt: instantOrUndefined(row.revokedAt),
});

const toStored = (row: Row): StoredInvitation => ({
  id: row.id,
  householdId: row.householdId,
  createdBy: row.createdBy,
  label: row.label ?? undefined,
  createdAt: Temporal.Instant.from(row.createdAt),
});

const pendingIn = (tx: Pick<Db, "select">, householdId: string, now: Temporal.Instant): Row[] =>
  tx
    .select()
    .from(invitations)
    .where(eq(invitations.householdId, householdId))
    .orderBy(invitations.createdAt)
    .all()
    .filter((row) => invitationState(times(row), now) === "pending");

export function invitationSection(db: Db): InvitationSection {
  return {
    createInvitation: (input) =>
      db.transaction(
        (tx) => {
          const memberCount = tx
            .select({ id: members.id })
            .from(members)
            .where(and(eq(members.householdId, input.householdId), isNull(members.removedAt)))
            .all().length;
          if (householdIsFull(memberCount, pendingIn(tx, input.householdId, input.now).length)) {
            return { ok: false, reason: "household_full" } as const;
          }
          tx.insert(invitations)
            .values({
              id: input.id,
              householdId: input.householdId,
              createdBy: input.createdBy,
              tokenHash: input.tokenHash,
              label: input.label ?? null,
              createdAt: input.now.toString(),
            })
            .run();
          return { ok: true } as const;
        },
        { behavior: "immediate" },
      ),

    listPendingInvitations: (householdId, now) => pendingIn(db, householdId, now).map(toStored),

    revokeInvitation: ({ id, householdId, now }) =>
      db.transaction(
        (tx) => {
          const row = tx
            .select()
            .from(invitations)
            .where(and(eq(invitations.id, id), eq(invitations.householdId, householdId)))
            .get();
          if (!row) return { ok: false, reason: "not_found" } as const;
          if (invitationState(times(row), now) !== "pending") {
            return { ok: false, reason: "not_pending" } as const;
          }
          tx.update(invitations)
            .set({ revokedAt: now.toString() })
            .where(eq(invitations.id, id))
            .run();
          return { ok: true } as const;
        },
        { behavior: "immediate" },
      ),

    findInvitationByToken: (tokenHash, now) => {
      const row = db.select().from(invitations).where(eq(invitations.tokenHash, tokenHash)).get();
      if (!row) return undefined;
      const household = db
        .select()
        .from(households)
        .where(eq(households.id, row.householdId))
        .get();
      const inviter = db.select().from(members).where(eq(members.id, row.createdBy)).get();
      if (!household || !inviter) return undefined;
      return {
        invitation: toStored(row),
        state: invitationState(times(row), now),
        household: { id: household.id, name: household.name },
        invitedBy: { name: inviter.name },
      };
    },

    joinHousehold: (input) =>
      db.transaction(
        (tx): JoinedHousehold => {
          const row = tx
            .select()
            .from(invitations)
            .where(eq(invitations.tokenHash, input.tokenHash))
            .get();
          if (!row) return { ok: false, reason: "invitation_not_found" };
          const state = invitationState(times(row), input.now);
          if (state !== "pending") return { ok: false, reason: `invitation_${state}` };

          const current = tx
            .select()
            .from(members)
            .where(and(eq(members.householdId, row.householdId), isNull(members.removedAt)))
            .all();
          const name = validateMemberName(
            input.name,
            current.map((member) => member.name),
          );
          if (!name.ok) {
            return {
              ok: false,
              reason: name.reason === "taken" ? "name_taken" : "invalid_member_name",
            };
          }
          const tint = firstFreeTint(current.map((member) => member.tint as Tint));
          if (tint === undefined) return { ok: false, reason: "household_full" };

          const createdAt = input.now.toString();
          tx.insert(members)
            .values({
              id: input.memberId,
              householdId: row.householdId,
              name: name.name,
              role: "member",
              tint,
              avatar: input.emoji ?? null,
              createdAt,
            })
            .run();
          if (input.passkey) {
            tx.insert(passkeys)
              .values({
                id: input.passkey.id,
                householdId: row.householdId,
                memberId: input.memberId,
                publicKey: Buffer.from(input.passkey.publicKey).toString("base64url"),
                counter: input.passkey.counter,
                transports: JSON.stringify(input.passkey.transports),
                deviceName: input.passkey.deviceName,
                createdAt,
                lastUsedAt: null,
              })
              .run();
          }
          tx.update(invitations)
            .set({ usedAt: createdAt, usedBy: input.memberId })
            .where(eq(invitations.id, row.id))
            .run();
          return { ok: true, householdId: row.householdId, memberId: input.memberId };
        },
        { behavior: "immediate" },
      ),
  };
}
