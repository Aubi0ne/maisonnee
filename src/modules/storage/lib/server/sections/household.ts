import { and, eq, isNull, ne } from "drizzle-orm";
import {
  checkMemberAction,
  sameMemberName,
  type HouseholdSettings,
  type MemberAction,
  type Role,
  type Theme,
  type Tint,
  type ValidationRule,
} from "../../../../household";
import type { Db } from "../database";
import {
  households,
  invitations,
  members,
  passkeys,
  recoveryLinks,
  sessions,
  taskSteps,
  tasks,
} from "../schema";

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
  /** Instant d'arrivée dans le foyer. */
  readonly createdAt: Temporal.Instant;
  /** Retrait doux : un ancien membre garde son nom pour l'historique. */
  readonly removedAt: Temporal.Instant | undefined;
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
  readonly quietHours: { readonly startHour: number; readonly endHour: number };
  readonly validationRule: ValidationRule;
};

/** Issue d'un changement de rôle ou d'un retrait par un admin. */
export type MemberChange =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "not_found" | "forbidden" | "last_admin" };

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
  /** Enregistre les réglages du foyer (heures calmes, règle de validation). */
  readonly updateHouseholdSettings: (householdId: string, settings: HouseholdSettings) => void;
  /**
   * Met à jour le profil. L'index unique (foyer, teinte) garantit qu'une teinte prise entre-temps
   * donne `tint_taken`, même si deux requêtes arrivent ensemble.
   */
  readonly updateMember: (memberId: string, patch: MemberPatch) => UpdatedMember;
  /** Les membres actifs du foyer, du plus ancien au plus récent. */
  readonly listMembers: (householdId: string) => readonly StoredMember[];
  /** Tous les membres, anciens compris : noms et avatars nécessaires à l'historique des tâches. */
  readonly listMembersIncludingRemoved: (householdId: string) => readonly StoredMember[];
  /** Le membre actif de ce nom (sans distinguer la casse), `undefined` s'il n'y en a pas. */
  readonly findActiveMemberByName: (name: string) => StoredMember | undefined;
  /**
   * Un admin promeut (`admin`) ou rétrograde (`member`) un membre actif de son foyer. Les règles du
   * domaine sont revérifiées dans une transaction qui prend le verrou d'écriture avant de compter
   * les admins : deux rétrogradations concurrentes ne laissent jamais le foyer sans admin.
   */
  readonly changeMemberRole: (input: {
    readonly actorId: string;
    readonly targetId: string;
    readonly role: Role;
  }) => MemberChange;
  /**
   * Retrait doux par un admin, en une transaction : le membre devient un ancien membre (son nom
   * reste), sa teinte est libérée, ses sessions, passkeys, lien de récupération et invitations en
   * attente sont révoqués.
   */
  readonly removeMember: (input: {
    readonly actorId: string;
    readonly targetId: string;
    readonly now: Temporal.Instant;
  }) => MemberChange;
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
  createdAt: Temporal.Instant.from(row.createdAt),
  removedAt: row.removedAt ? Temporal.Instant.from(row.removedAt) : undefined,
});

const activeMember = (id: string) => and(eq(members.id, id), isNull(members.removedAt));

const isUniqueViolation = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "SQLITE_CONSTRAINT_UNIQUE";

/**
 * Dans une transaction déjà ouverte : retrouve l'acteur et la cible (actifs, du même foyer), fait
 * juger l'action par le domaine d'après les admins actifs d'à présent, puis `apply` l'écrit.
 */
function withActorAndTarget(
  tx: Pick<Db, "select">,
  actorId: string,
  targetId: string,
  action: MemberAction,
  apply: () => void,
): MemberChange {
  const actor = tx.select().from(members).where(activeMember(actorId)).get();
  if (!actor) return { ok: false, reason: "forbidden" };
  const target = tx
    .select()
    .from(members)
    .where(and(activeMember(targetId), eq(members.householdId, actor.householdId)))
    .get();
  if (!target) return { ok: false, reason: "not_found" };
  const adminCount = tx
    .select({ id: members.id })
    .from(members)
    .where(
      and(
        eq(members.householdId, actor.householdId),
        eq(members.role, "admin"),
        isNull(members.removedAt),
      ),
    )
    .all().length;
  const checked = checkMemberAction(actor, target, action, adminCount);
  if (!checked.ok) return checked;
  apply();
  return { ok: true };
}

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
        .where(activeMember(memberId))
        .get();
      if (!row) return undefined;
      return {
        member: toStoredMember(row.member),
        household: {
          id: row.household.id,
          name: row.household.name,
          timeZone: row.household.timeZone,
          quietHours: {
            startHour: row.household.quietStartHour,
            endHour: row.household.quietEndHour,
          },
          validationRule: row.household.validationRule,
        },
      };
    },

    listOtherMembers: (memberId) => {
      const own = db
        .select({ householdId: members.householdId })
        .from(members)
        .where(activeMember(memberId))
        .get();
      if (!own) return [];
      return db
        .select()
        .from(members)
        .where(
          and(
            eq(members.householdId, own.householdId),
            ne(members.id, memberId),
            isNull(members.removedAt),
          ),
        )
        .all()
        .map(toStoredMember);
    },

    updateHouseholdSettings: (householdId, settings) => {
      db.update(households)
        .set({
          quietStartHour: settings.quietHours.startHour,
          quietEndHour: settings.quietHours.endHour,
          validationRule: settings.validationRule,
        })
        .where(eq(households.id, householdId))
        .run();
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
            .where(activeMember(memberId))
            .get();
          return exists ? { ok: true } : { ok: false, reason: "not_found" };
        }
        const updated = db.update(members).set(set).where(activeMember(memberId)).returning().get();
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
        .where(and(eq(members.householdId, householdId), isNull(members.removedAt)))
        .orderBy(members.createdAt, members.tint)
        .all()
        .map(toStoredMember),

    listMembersIncludingRemoved: (householdId) =>
      db
        .select()
        .from(members)
        .where(eq(members.householdId, householdId))
        .orderBy(members.createdAt, members.tint)
        .all()
        .map(toStoredMember),

    findActiveMemberByName: (name) =>
      db
        .select()
        .from(members)
        .where(isNull(members.removedAt))
        .all()
        .map(toStoredMember)
        .find((member) => sameMemberName(member.name, name)),

    changeMemberRole: ({ actorId, targetId, role }) =>
      db.transaction(
        (tx): MemberChange =>
          withActorAndTarget(tx, actorId, targetId, role === "admin" ? "promote" : "demote", () => {
            tx.update(members).set({ role }).where(eq(members.id, targetId)).run();
          }),
        { behavior: "immediate" },
      ),

    removeMember: ({ actorId, targetId, now }) =>
      db.transaction(
        (tx): MemberChange =>
          withActorAndTarget(tx, actorId, targetId, "remove", () => {
            const removedAt = now.toString();
            // Ses tâches et ses étapes passent à l'admin qui le retire, dans la même transaction
            // (GLOSSARY : l'ancien membre reste visible dans l'historique, plus dans les owners).
            tx.update(tasks).set({ ownerId: actorId }).where(eq(tasks.ownerId, targetId)).run();
            tx.update(taskSteps)
              .set({ ownerId: actorId })
              .where(eq(taskSteps.ownerId, targetId))
              .run();
            tx.update(members).set({ removedAt }).where(eq(members.id, targetId)).run();
            tx.delete(sessions).where(eq(sessions.memberId, targetId)).run();
            tx.delete(passkeys).where(eq(passkeys.memberId, targetId)).run();
            tx.delete(recoveryLinks).where(eq(recoveryLinks.memberId, targetId)).run();
            tx.update(invitations)
              .set({ revokedAt: removedAt })
              .where(
                and(
                  eq(invitations.createdBy, targetId),
                  isNull(invitations.usedAt),
                  isNull(invitations.revokedAt),
                ),
              )
              .run();
          }),
        { behavior: "immediate" },
      ),
  };
}
