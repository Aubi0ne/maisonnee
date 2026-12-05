// Schéma Drizzle unique (source de `bun run db:generate`, ADR 0003). Instants en ISO-8601 UTC ;
// chaque table métier porte `household_id`.
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const households = sqliteTable("households", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  timeZone: text("time_zone").notNull(),
  /** Heures calmes locales `[début, fin)`, 0–23 et distinctes (spec §4.4). */
  quietStartHour: integer("quiet_start_hour").notNull().default(21),
  quietEndHour: integer("quiet_end_hour").notNull().default(8),
  /** Qui valide les propositions (spec §4.5, ADR 0021). */
  validationRule: text("validation_rule", { enum: ["any_other_member", "admins"] })
    .notNull()
    .default("any_other_member"),
  createdAt: text("created_at").notNull(),
});

export const members = sqliteTable(
  "members",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id),
    name: text("name").notNull(),
    role: text("role", { enum: ["admin", "member"] }).notNull(),
    tint: integer("tint").notNull(),
    /** Emoji de la grille d'avatars ; absent, le membre est affiché par ses initiales. */
    avatar: text("avatar"),
    theme: text("theme", { enum: ["auto", "light", "dark"] })
      .notNull()
      .default("auto"),
    createdAt: text("created_at").notNull(),
    /** Retrait doux : un ancien membre garde son nom (historique) mais n'est plus actif. */
    removedAt: text("removed_at"),
  },
  (table) => [
    index("members_household_idx").on(table.householdId),
    // Une teinte par membre **actif** : celle d'un ancien membre est libre (il garde sa ligne).
    uniqueIndex("members_household_tint_unique")
      .on(table.householdId, table.tint)
      .where(sql`${table.removedAt} is null`),
  ],
);

/** Invitations : seul le SHA-256 (hex) du jeton est stocké ; l'état se déduit des instants. */
export const invitations = sqliteTable(
  "invitations",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id),
    createdBy: text("created_by")
      .notNull()
      .references(() => members.id),
    tokenHash: text("token_hash").notNull().unique(),
    /** « Pour qui ? », facultatif ; pré-remplit le nom de l'invité. */
    label: text("label"),
    createdAt: text("created_at").notNull(),
    usedAt: text("used_at"),
    usedBy: text("used_by").references(() => members.id),
    revokedAt: text("revoked_at"),
  },
  (table) => [index("invitations_household_idx").on(table.householdId)],
);

/**
 * Lien de récupération : au plus un par membre (un nouveau remplace le précédent). Seul le SHA-256
 * (hex) du jeton est stocké ; l'état se déduit des instants.
 */
export const recoveryLinks = sqliteTable("recovery_links", {
  memberId: text("member_id")
    .primaryKey()
    .references(() => members.id),
  tokenHash: text("token_hash").notNull().unique(),
  /** L'admin qui l'a généré ; absent quand c'est la commande opérateur. */
  createdBy: text("created_by").references(() => members.id),
  createdAt: text("created_at").notNull(),
  usedAt: text("used_at"),
});

export const passkeys = sqliteTable(
  "passkeys",
  {
    /** Identifiant de credential WebAuthn (base64url). */
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id),
    publicKey: text("public_key").notNull(),
    counter: integer("counter").notNull(),
    /** Tableau JSON de transports (`internal`, `hybrid`…). */
    transports: text("transports").notNull(),
    deviceName: text("device_name").notNull(),
    createdAt: text("created_at").notNull(),
    lastUsedAt: text("last_used_at"),
  },
  (table) => [index("passkeys_member_idx").on(table.memberId)],
);

export const sessions = sqliteTable(
  "sessions",
  {
    /** SHA-256 (hex) du jeton de 32 octets : le jeton lui-même n'est jamais stocké. */
    tokenHash: text("token_hash").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id),
    createdAt: text("created_at").notNull(),
    extendedAt: text("extended_at").notNull(),
    expiresAt: text("expires_at").notNull(),
  },
  (table) => [index("sessions_member_idx").on(table.memberId)],
);

/**
 * Tâches du foyer : une règle (rythme et/ou délai max, ou échéance d'une ponctuelle), jamais un
 * état dérivé (ADR 0015). `deleted_at` porte la suppression douce du ticket 4.
 */
export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id),
    ownerId: text("owner_id")
      .notNull()
      .references(() => members.id),
    title: text("title").notNull(),
    emoji: text("emoji").notNull(),
    kind: text("kind", { enum: ["recurring", "once"] }).notNull(),
    /** `null` : routine à délai max seul, ou ponctuelle. */
    scheduleKind: text("schedule_kind", { enum: ["weekdays", "interval"] }),
    /** Tableau JSON de jours ISO (1 = lundi … 7 = dimanche). */
    scheduleWeekdays: text("schedule_weekdays"),
    scheduleIntervalDays: integer("schedule_interval_days"),
    scheduleEffectiveFrom: text("schedule_effective_from").notNull(),
    startDate: text("start_date").notNull(),
    maxDelayDays: integer("max_delay_days"),
    dueDate: text("due_date"),
    notes: text("notes"),
    trigger: text("trigger", { enum: ["auto", "manual"] }).notNull(),
    weightExecution: integer("weight_execution").notNull(),
    weightThinking: integer("weight_thinking").notNull(),
    createdAt: text("created_at").notNull(),
    deletedAt: text("deleted_at"),
  },
  (table) => [
    index("tasks_household_idx").on(table.householdId),
    index("tasks_owner_idx").on(table.ownerId),
  ],
);

/** Validations immuables : `id` généré par le client (idempotence du rejeu, ADR 0015). */
export const taskCompletions = sqliteTable(
  "task_completions",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id),
    completedByMemberId: text("completed_by_member_id")
      .notNull()
      .references(() => members.id),
    completedAt: text("completed_at").notNull(),
    isHelp: integer("is_help", { mode: "boolean" }).notNull(),
    /** Cycle dont la dernière étape a créé cette validation (ADR 0015). */
    cycleId: text("cycle_id"),
    cancelledAt: text("cancelled_at"),
    cancelledByMemberId: text("cancelled_by_member_id").references(() => members.id),
  },
  (table) => [
    index("task_completions_household_idx").on(table.householdId),
    index("task_completions_task_idx").on(table.taskId),
  ],
);

/** Étapes ordonnées d'une routine séquentielle (2 à 10, ou aucune). */
export const taskSteps = sqliteTable(
  "task_steps",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id),
    position: integer("position").notNull(),
    label: text("label").notNull(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => members.id),
    delayMinutes: integer("delay_minutes").notNull(),
  },
  (table) => [
    index("task_steps_household_idx").on(table.householdId),
    index("task_steps_task_idx").on(table.taskId),
    index("task_steps_owner_idx").on(table.ownerId),
  ],
);

/**
 * Coches d'étapes immuables : `id` généré par le client, `cycle_id` relie les coches d'un même
 * déroulé, `unchecked_at` marque une décoche sans effacer l'historique (ADR 0015).
 */
export const taskStepChecks = sqliteTable(
  "task_step_checks",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id),
    cycleId: text("cycle_id").notNull(),
    stepId: text("step_id").notNull(),
    checkedByMemberId: text("checked_by_member_id")
      .notNull()
      .references(() => members.id),
    checkedAt: text("checked_at").notNull(),
    isHelp: integer("is_help", { mode: "boolean" }).notNull(),
    uncheckedAt: text("unchecked_at"),
    uncheckedByMemberId: text("unchecked_by_member_id").references(() => members.id),
  },
  (table) => [
    index("task_step_checks_household_idx").on(table.householdId),
    index("task_step_checks_task_idx").on(table.taskId),
    index("task_step_checks_cycle_idx").on(table.cycleId),
  ],
);

/** Challenges WebAuthn : usage unique, expiration courte. */
export const challenges = sqliteTable("challenges", {
  id: text("id").primaryKey(),
  kind: text("kind", {
    enum: ["registration", "recovery", "add_passkey", "authentication"],
  }).notNull(),
  challenge: text("challenge").notNull(),
  /** Données validées au début de la cérémonie (JSON), reprises à sa vérification. */
  payload: text("payload"),
  expiresAt: text("expires_at").notNull(),
});
