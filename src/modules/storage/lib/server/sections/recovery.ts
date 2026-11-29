import { and, eq, isNull } from "drizzle-orm";
import { checkMemberAction } from "../../../../household";
import { recoveryState, type RecoveryFailure, type RecoveryState } from "../../../../recovery";
import type { Db } from "../database";
import { members, passkeys, recoveryLinks } from "../schema";
import type { NewPasskey } from "./household";

export type FoundRecoveryLink = {
  readonly state: RecoveryState;
  readonly member: { readonly id: string; readonly name: string };
};

export type SavedRecoveryLink =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "not_found" | "forbidden" };

export type ConsumedRecoveryLink =
  | { readonly ok: true; readonly memberId: string }
  | { readonly ok: false; readonly reason: RecoveryFailure | "passkey_exists" };

export type RecoverySection = {
  /**
   * Enregistre le lien de ce membre actif (hash du jeton) et remplace le précédent, qui devient
   * introuvable. Avec `requestedBy`, l'admin demandeur est revérifié dans la transaction : un autre
   * membre que lui, un admin actif ; sans lui (commande opérateur), seul le membre est vérifié.
   */
  readonly saveRecoveryLink: (input: {
    readonly memberId: string;
    readonly tokenHash: string;
    readonly requestedBy?: string | undefined;
    readonly now: Temporal.Instant;
  }) => SavedRecoveryLink;
  readonly findRecoveryLink: (
    tokenHash: string,
    now: Temporal.Instant,
  ) => FoundRecoveryLink | undefined;
  /**
   * Consomme le lien : ajoute la passkey au membre (les anciennes restent) et marque le lien
   * utilisé, dans une transaction qui revérifie son état : deux usages concurrents, un seul réussit.
   */
  readonly consumeRecoveryLink: (input: {
    readonly tokenHash: string;
    readonly passkey: NewPasskey;
    readonly now: Temporal.Instant;
  }) => ConsumedRecoveryLink;
};

const times = (row: typeof recoveryLinks.$inferSelect) => ({
  createdAt: Temporal.Instant.from(row.createdAt),
  usedAt: row.usedAt === null ? undefined : Temporal.Instant.from(row.usedAt),
});

const activeMember = (id: string) => and(eq(members.id, id), isNull(members.removedAt));

export function recoverySection(db: Db): RecoverySection {
  return {
    saveRecoveryLink: ({ memberId, tokenHash, requestedBy, now }) =>
      db.transaction(
        (tx): SavedRecoveryLink => {
          const target = tx.select().from(members).where(activeMember(memberId)).get();
          if (!target) return { ok: false, reason: "not_found" };
          if (requestedBy !== undefined) {
            const actor = tx.select().from(members).where(activeMember(requestedBy)).get();
            if (!actor || actor.householdId !== target.householdId) {
              return { ok: false, reason: "forbidden" };
            }
            // Les admins ne comptent pas ici : « récupérer » ne dépend que des identités et du rôle.
            if (!checkMemberAction(actor, target, "recover", 0).ok) {
              return { ok: false, reason: "forbidden" };
            }
          }
          const createdAt = now.toString();
          tx.insert(recoveryLinks)
            .values({
              memberId,
              tokenHash,
              createdBy: requestedBy ?? null,
              createdAt,
              usedAt: null,
            })
            .onConflictDoUpdate({
              target: recoveryLinks.memberId,
              set: { tokenHash, createdBy: requestedBy ?? null, createdAt, usedAt: null },
            })
            .run();
          return { ok: true };
        },
        { behavior: "immediate" },
      ),

    findRecoveryLink: (tokenHash, now) => {
      const row = db
        .select({ link: recoveryLinks, member: members })
        .from(recoveryLinks)
        .innerJoin(members, eq(members.id, recoveryLinks.memberId))
        .where(and(eq(recoveryLinks.tokenHash, tokenHash), isNull(members.removedAt)))
        .get();
      if (!row) return undefined;
      return {
        state: recoveryState(times(row.link), now),
        member: { id: row.member.id, name: row.member.name },
      };
    },

    consumeRecoveryLink: ({ tokenHash, passkey, now }) =>
      db.transaction(
        (tx): ConsumedRecoveryLink => {
          const row = tx
            .select({ link: recoveryLinks, member: members })
            .from(recoveryLinks)
            .innerJoin(members, eq(members.id, recoveryLinks.memberId))
            .where(and(eq(recoveryLinks.tokenHash, tokenHash), isNull(members.removedAt)))
            .get();
          if (!row) return { ok: false, reason: "recovery_not_found" };
          const state = recoveryState(times(row.link), now);
          if (state !== "pending") return { ok: false, reason: `recovery_${state}` };
          if (
            tx.select({ id: passkeys.id }).from(passkeys).where(eq(passkeys.id, passkey.id)).get()
          ) {
            return { ok: false, reason: "passkey_exists" };
          }
          const createdAt = now.toString();
          tx.insert(passkeys)
            .values({
              id: passkey.id,
              householdId: row.member.householdId,
              memberId: row.member.id,
              publicKey: Buffer.from(passkey.publicKey).toString("base64url"),
              counter: passkey.counter,
              transports: JSON.stringify(passkey.transports),
              deviceName: passkey.deviceName,
              createdAt,
              lastUsedAt: null,
            })
            .run();
          tx.update(recoveryLinks)
            .set({ usedAt: createdAt })
            .where(eq(recoveryLinks.memberId, row.member.id))
            .run();
          return { ok: true, memberId: row.member.id };
        },
        { behavior: "immediate" },
      ),
  };
}
