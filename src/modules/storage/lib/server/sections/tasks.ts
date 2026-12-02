/**
 * Stockage des tâches (ADR 0013, 0015) : la règle et les validations immuables, jamais l'état
 * dérivé. Les jours sont des `AAAA-MM-JJ` du fuseau du foyer, les instants de l'ISO UTC.
 */
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import type { Completion, Schedule, Task, Weekday, Weight } from "../../../../tasks";
import type { Db } from "../database";
import { taskCompletions, tasks } from "../schema";

type TaskRow = typeof tasks.$inferSelect;
type CompletionRow = typeof taskCompletions.$inferSelect;

export type StoredCompletionInput = Completion & { readonly householdId: string };

export type AddedTaskCompletion =
  | { readonly ok: true; readonly completion: Completion }
  | { readonly ok: false; readonly reason: "exists"; readonly completion: Completion };

export type TasksSection = {
  /** Toutes les tâches non supprimées du foyer, de la plus ancienne à la plus récente. */
  readonly listTasks: (householdId: string) => readonly Task[];
  readonly findTask: (taskId: string) => Task | undefined;
  readonly createTask: (task: Task) => void;
  /** Réécrit les champs modifiables d'une tâche existante (le type et le foyer ne changent pas). */
  readonly updateTask: (task: Task) => void;
  /** Toutes les validations du foyer, annulées comprises (ADR 0015 : jamais de troncature). */
  readonly listTaskCompletions: (householdId: string) => readonly Completion[];
  readonly findTaskCompletion: (completionId: string) => Completion | undefined;
  /** Ajoute une validation ; un identifiant client déjà présent est rendu tel quel (idempotence). */
  readonly addTaskCompletion: (input: StoredCompletionInput) => AddedTaskCompletion;
  readonly cancelTaskCompletion: (input: {
    readonly completionId: string;
    readonly cancelledAt: Temporal.Instant;
    readonly cancelledByMemberId: string;
  }) => Completion | undefined;
  /** Une tâche, même supprimée (pour la restaurer). */
  readonly findTaskIncludingDeleted: (taskId: string) => Task | undefined;
  /**
   * Suppression douce : pose `deletedAt` s'il est absent (la première suppression fait foi) ;
   * la tâche et ses validations restent. Rend la tâche telle qu'elle est stockée ensuite.
   */
  readonly softDeleteTask: (taskId: string, deletedAt: Temporal.Instant) => Task | undefined;
  /** Annule la suppression douce ; sans effet sur une tâche active. */
  readonly restoreTask: (taskId: string) => Task | undefined;
  /** Les `limit` validations les plus récentes d'une tâche, annulées comprises. */
  readonly listTaskActivity: (taskId: string, limit: number) => readonly Completion[];
};

const instantOrUndefined = (value: string | null) =>
  value === null ? undefined : Temporal.Instant.from(value);

function scheduleOf(row: TaskRow): Schedule | undefined {
  if (row.scheduleKind === "weekdays") {
    const weekdays = JSON.parse(row.scheduleWeekdays ?? "[]") as Weekday[];
    return { kind: "weekdays", weekdays };
  }
  if (row.scheduleKind === "interval" && row.scheduleIntervalDays !== null) {
    return { kind: "interval", days: row.scheduleIntervalDays };
  }
  return undefined;
}

function scheduleColumns(schedule: Schedule | undefined) {
  return {
    scheduleKind: schedule?.kind ?? null,
    scheduleWeekdays: schedule?.kind === "weekdays" ? JSON.stringify(schedule.weekdays) : null,
    scheduleIntervalDays: schedule?.kind === "interval" ? schedule.days : null,
  };
}

function taskColumns(task: Task) {
  const schedule = task.schedule;
  return {
    id: task.id,
    householdId: task.householdId,
    ownerId: task.ownerId,
    title: task.title,
    emoji: task.emoji,
    kind: task.kind,
    ...scheduleColumns(schedule),
    startDate: task.startDate.toString(),
    scheduleEffectiveFrom: task.scheduleEffectiveFrom.toString(),
    maxDelayDays: task.maxDelayDays ?? null,
    dueDate: task.dueDate?.toString() ?? null,
    notes: task.notes ?? null,
    trigger: task.trigger,
    weightExecution: task.weights.execution,
    weightThinking: task.weights.thinking,
    createdAt: task.createdAt.toString(),
    deletedAt: task.deletedAt?.toString() ?? null,
  };
}

function toStoredTask(row: TaskRow): Task {
  const schedule = scheduleOf(row);
  return {
    id: row.id,
    householdId: row.householdId,
    ownerId: row.ownerId,
    title: row.title,
    emoji: row.emoji,
    kind: row.kind,
    ...(schedule ? { schedule } : {}),
    startDate: Temporal.PlainDate.from(row.startDate),
    scheduleEffectiveFrom: Temporal.PlainDate.from(row.scheduleEffectiveFrom),
    ...(row.maxDelayDays === null ? {} : { maxDelayDays: row.maxDelayDays }),
    ...(row.dueDate === null ? {} : { dueDate: Temporal.PlainDate.from(row.dueDate) }),
    ...(row.notes === null ? {} : { notes: row.notes }),
    trigger: row.trigger,
    weights: {
      execution: row.weightExecution as Weight,
      thinking: row.weightThinking as Weight,
    },
    createdAt: Temporal.Instant.from(row.createdAt),
    deletedAt: instantOrUndefined(row.deletedAt),
  };
}

const toStoredCompletion = (row: CompletionRow): Completion => ({
  id: row.id,
  householdId: row.householdId,
  taskId: row.taskId,
  completedByMemberId: row.completedByMemberId,
  completedAt: Temporal.Instant.from(row.completedAt),
  isHelp: row.isHelp,
  ...(row.cancelledAt === null ? {} : { cancelledAt: Temporal.Instant.from(row.cancelledAt) }),
  ...(row.cancelledByMemberId === null ? {} : { cancelledByMemberId: row.cancelledByMemberId }),
});

export function tasksSection(db: Db): TasksSection {
  return {
    listTasks: (householdId) =>
      db
        .select()
        .from(tasks)
        .where(eq(tasks.householdId, householdId))
        .orderBy(asc(tasks.createdAt), asc(tasks.id))
        .all()
        .filter((row) => row.deletedAt === null)
        .map(toStoredTask),

    findTask: (taskId) => {
      const row = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
      return row && row.deletedAt === null ? toStoredTask(row) : undefined;
    },

    createTask: (task) => {
      db.insert(tasks).values(taskColumns(task)).run();
    },

    updateTask: (task) => {
      db.update(tasks).set(taskColumns(task)).where(eq(tasks.id, task.id)).run();
    },

    listTaskCompletions: (householdId) =>
      db
        .select()
        .from(taskCompletions)
        .where(eq(taskCompletions.householdId, householdId))
        .orderBy(asc(taskCompletions.completedAt), asc(taskCompletions.id))
        .all()
        .map(toStoredCompletion),

    findTaskCompletion: (completionId) => {
      const row = db
        .select()
        .from(taskCompletions)
        .where(eq(taskCompletions.id, completionId))
        .get();
      return row ? toStoredCompletion(row) : undefined;
    },

    addTaskCompletion: (input) => {
      const inserted = db
        .insert(taskCompletions)
        .values({
          id: input.id,
          householdId: input.householdId,
          taskId: input.taskId,
          completedByMemberId: input.completedByMemberId,
          completedAt: input.completedAt.toString(),
          isHelp: input.isHelp,
          cancelledAt: input.cancelledAt?.toString() ?? null,
          cancelledByMemberId: input.cancelledByMemberId ?? null,
        })
        .onConflictDoNothing({ target: taskCompletions.id })
        .returning()
        .get();
      if (!inserted) {
        const existing = db
          .select()
          .from(taskCompletions)
          .where(eq(taskCompletions.id, input.id))
          .get();
        if (!existing) throw new Error(`Validation introuvable après conflit : ${input.id}`);
        return { ok: false, reason: "exists", completion: toStoredCompletion(existing) };
      }
      return { ok: true, completion: toStoredCompletion(inserted) };
    },

    cancelTaskCompletion: ({ completionId, cancelledAt, cancelledByMemberId }) => {
      const row = db
        .update(taskCompletions)
        .set({ cancelledAt: cancelledAt.toString(), cancelledByMemberId })
        .where(eq(taskCompletions.id, completionId))
        .returning()
        .get();
      return row ? toStoredCompletion(row) : undefined;
    },

    findTaskIncludingDeleted: (taskId) => {
      const row = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
      return row ? toStoredTask(row) : undefined;
    },

    softDeleteTask: (taskId, deletedAt) => {
      db.update(tasks)
        .set({ deletedAt: deletedAt.toString() })
        .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)))
        .run();
      const row = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
      return row ? toStoredTask(row) : undefined;
    },

    restoreTask: (taskId) => {
      const row = db
        .update(tasks)
        .set({ deletedAt: null })
        .where(eq(tasks.id, taskId))
        .returning()
        .get();
      return row ? toStoredTask(row) : undefined;
    },

    listTaskActivity: (taskId, limit) =>
      db
        .select()
        .from(taskCompletions)
        .where(eq(taskCompletions.taskId, taskId))
        .orderBy(desc(taskCompletions.completedAt), desc(taskCompletions.id))
        .limit(limit)
        .all()
        .map(toStoredCompletion),
  };
}
