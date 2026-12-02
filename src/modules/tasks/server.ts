/**
 * Tâches côté serveur : lecture d'Aujourd'hui (règles pures appliquées ici, ADR 0015), validation
 * idempotente par identifiant client, annulation limitée au jour du foyer, et services de création
 * utilisés par le seed et le formulaire à venir.
 *
 * `GET /tasks` ne tronque jamais l'historique : chaque tâche porte sa dernière validation non
 * annulée quel que soit son âge et toutes les validations du jour (annulées comprises). Aucun état
 * dérivé n'est stocké.
 */
import { Hono, type Context } from "hono";
import { currentMember, jsonBody, type AuthDeps } from "../auth/server";
import type { Clock } from "../clock";
import type { Storage, StoredMember } from "../storage/server";
import {
  canCancelCompletion,
  CompleteInput,
  coverageBeforeDay,
  formatDayLabel,
  localDay,
  taskState,
  TASK_TITLE_MAX,
  validateTaskRule,
  validateWeights,
  type Completion,
  type CompletionView,
  type NewTask,
  type Schedule,
  type Task,
  type TaskRuleFailure,
  type TasksPayload,
  type TaskView,
} from "./index";

export type CreateTaskInput = NewTask & {
  readonly id?: string;
  /** Instant de création, quand le seed reconstitue un ordre stable. */
  readonly createdAt?: Temporal.Instant | undefined;
};

export type CreateTaskResult =
  | { readonly ok: true; readonly task: Task }
  | {
      readonly ok: false;
      readonly reason:
        | "invalid_owner"
        | "invalid_title"
        | "invalid_emoji"
        | "invalid_weight"
        | TaskRuleFailure;
    };

function identityIssue(input: CreateTaskInput): "invalid_title" | "invalid_emoji" | undefined {
  const title = input.title.trim();
  if (title.length === 0 || Array.from(title).length > TASK_TITLE_MAX) return "invalid_title";
  if (input.emoji.length === 0 || Array.from(input.emoji).length > 8) return "invalid_emoji";
  return undefined;
}

function taskFromInput(
  owner: NonNullable<ReturnType<Storage["findMember"]>>,
  clock: Clock,
  input: CreateTaskInput,
): Task {
  const today = localDay(clock(), owner.household.timeZone);
  const startDate = input.startDate ?? input.scheduleEffectiveFrom ?? today;
  return {
    id: input.id ?? crypto.randomUUID(),
    householdId: owner.household.id,
    ownerId: input.ownerId,
    title: input.title.trim(),
    emoji: input.emoji,
    kind: input.kind,
    ...(input.schedule ? { schedule: input.schedule } : {}),
    startDate,
    scheduleEffectiveFrom: input.scheduleEffectiveFrom ?? startDate,
    ...(input.maxDelayDays === undefined ? {} : { maxDelayDays: input.maxDelayDays }),
    ...(input.dueDate === undefined ? {} : { dueDate: input.dueDate }),
    trigger: input.trigger,
    weights: input.weights,
    createdAt: input.createdAt ?? clock(),
  };
}

/** Crée une tâche en validant sa règle ; les jours manquants sont ceux du foyer, à l'instant reçu. */
export function createTask(
  storage: Pick<Storage, "findMember" | "createTask">,
  clock: Clock,
  input: CreateTaskInput,
): CreateTaskResult {
  const owner = storage.findMember(input.ownerId);
  if (!owner) return { ok: false, reason: "invalid_owner" };
  const identity = identityIssue(input);
  if (identity) return { ok: false, reason: identity };
  const task = taskFromInput(owner, clock, input);
  const rule = validateTaskRule(task) ?? validateWeights(task.weights);
  if (rule) return { ok: false, reason: rule };
  storage.createTask(task);
  return { ok: true, task };
}

export type RecordCompletionResult =
  | { readonly ok: true; readonly completion: Completion; readonly created: boolean }
  | {
      readonly ok: false;
      readonly reason: "task_not_found" | "member_not_found" | "completion_exists";
    };

/**
 * Enregistre une validation au nom de `memberId`. `isHelp` se déduit de l'owner. L'identifiant
 * client rend le rejeu idempotent ; un identifiant déjà pris par une autre tâche est refusé.
 */
export function recordCompletion(
  storage: Pick<Storage, "findTask" | "findMember" | "addTaskCompletion">,
  taskId: string,
  memberId: string,
  input: { readonly id: string; readonly completedAt: Temporal.Instant },
): RecordCompletionResult {
  const task = storage.findTask(taskId);
  if (!task) return { ok: false, reason: "task_not_found" };
  const member = storage.findMember(memberId);
  if (!member || member.household.id !== task.householdId) {
    return { ok: false, reason: "member_not_found" };
  }
  const added = storage.addTaskCompletion({
    id: input.id,
    householdId: task.householdId,
    taskId: task.id,
    completedByMemberId: memberId,
    completedAt: input.completedAt,
    isHelp: memberId !== task.ownerId,
  });
  if (!added.ok) {
    return added.completion.taskId === taskId
      ? { ok: true, completion: added.completion, created: false }
      : { ok: false, reason: "completion_exists" };
  }
  return { ok: true, completion: added.completion, created: true };
}

const completionView = (completion: Completion): CompletionView => ({
  id: completion.id,
  householdId: completion.householdId,
  taskId: completion.taskId,
  completedByMemberId: completion.completedByMemberId,
  completedAt: completion.completedAt.toString(),
  isHelp: completion.isHelp,
  cancelledAt: completion.cancelledAt?.toString() ?? null,
  cancelledByMemberId: completion.cancelledByMemberId ?? null,
});

const latestActive = (completions: readonly Completion[]): Completion | undefined =>
  completions
    .filter((completion) => completion.cancelledAt === undefined)
    .toSorted(
      (a, b) => Temporal.Instant.compare(a.completedAt, b.completedAt) || a.id.localeCompare(b.id),
    )
    .at(-1);

const stateView = (state: ReturnType<typeof taskState>) => ({
  isDue: state.isDue,
  isOverdue: state.isOverdue,
  isTomorrow: state.isTomorrow,
  isDoneToday: state.isDoneToday,
  section: state.section,
  reason: state.reason,
  nextOccurrence: state.nextOccurrence?.toString() ?? null,
  maxDueDate: state.maxDueDate?.toString() ?? null,
});

const taskView = (
  task: Task,
  completions: readonly Completion[],
  now: Temporal.Instant,
  timeZone: string,
  names: ReadonlyMap<string, string>,
): TaskView => {
  const own = completions.filter((completion) => completion.taskId === task.id);
  const last = latestActive(own);
  const today = localDay(now, timeZone);
  const todayCompletions = own.filter((completion) =>
    localDay(completion.completedAt, timeZone).equals(today),
  );
  const priorCoveredThrough = coverageBeforeDay(task, own, today, timeZone);
  return {
    id: task.id,
    householdId: task.householdId,
    title: task.title,
    emoji: task.emoji,
    kind: task.kind,
    ownerId: task.ownerId,
    trigger: task.trigger,
    weights: task.weights,
    schedule: task.schedule ?? null,
    startDate: task.startDate.toString(),
    scheduleEffectiveFrom: task.scheduleEffectiveFrom.toString(),
    maxDelayDays: task.maxDelayDays ?? null,
    dueDate: task.dueDate?.toString() ?? null,
    createdAt: task.createdAt.toString(),
    lastCompletion: last ? completionView(last) : null,
    todayCompletions: todayCompletions.map(completionView),
    priorCoveredThrough: priorCoveredThrough?.toString() ?? null,
    state: stateView(taskState(task, own, now, timeZone, names)),
  };
};

const memberView = (member: StoredMember) => ({
  id: member.id,
  name: member.name,
  tint: member.tint,
  avatar: member.avatar ?? null,
  removed: member.removedAt !== undefined,
});

const unauthorized = (c: Context) => c.json({ error: "unauthorized" } as const, 401);
const notFound = (c: Context) => c.json({ error: "not_found" } as const, 404);

/** Routes des tâches, montées sous `/api` par `src/server/app.ts`. */
export function tasksRoutes(deps: AuthDeps) {
  const { storage, clock } = deps;

  return new Hono()
    .get("/tasks", (c) => {
      const member = currentMember(c, deps);
      if (!member) return unauthorized(c);
      const found = storage.findMember(member.id);
      if (!found) return unauthorized(c);
      const now = clock();
      const timeZone = found.household.timeZone;
      const today = localDay(now, timeZone);
      const tasks = storage.listTasks(found.household.id);
      const completions = storage.listTaskCompletions(found.household.id);
      const members = storage.listMembersIncludingRemoved(found.household.id);
      const names = new Map(members.map((other) => [other.id, other.name]));
      const payload: TasksPayload = {
        today: today.toString(),
        todayLabel: formatDayLabel(today),
        timeZone,
        members: members.map(memberView),
        tasks: tasks.map((task) => taskView(task, completions, now, timeZone, names)),
      };
      return c.json(payload, 200);
    })

    .post("/tasks/:id/complete", jsonBody(CompleteInput), (c) => {
      const member = currentMember(c, deps);
      if (!member) return unauthorized(c);
      const task = storage.findTask(c.req.param("id"));
      if (!task || task.householdId !== member.householdId) return notFound(c);
      const recorded = recordCompletion(storage, task.id, member.id, {
        id: c.req.valid("json").id,
        completedAt: clock(),
      });
      if (!recorded.ok) {
        if (recorded.reason === "member_not_found") return unauthorized(c);
        if (recorded.reason === "completion_exists") {
          return c.json({ error: "completion_exists" } as const, 409);
        }
        return notFound(c);
      }
      return c.json(
        { completion: completionView(recorded.completion) },
        recorded.created ? 201 : 200,
      );
    })

    .post("/tasks/:id/completions/:completionId/cancel", (c) => {
      const member = currentMember(c, deps);
      if (!member) return unauthorized(c);
      const task = storage.findTask(c.req.param("id"));
      if (!task || task.householdId !== member.householdId) return notFound(c);
      const completion = storage.findTaskCompletion(c.req.param("completionId"));
      if (!completion || completion.taskId !== task.id) return notFound(c);
      if (completion.cancelledAt !== undefined) {
        return c.json({ completion: completionView(completion) }, 200);
      }
      const now = clock();
      const found = storage.findMember(member.id);
      if (!found) return unauthorized(c);
      if (!canCancelCompletion(completion, now, found.household.timeZone)) {
        return c.json({ error: "completion_not_today" } as const, 409);
      }
      const cancelled = storage.cancelTaskCompletion({
        completionId: completion.id,
        cancelledAt: now,
        cancelledByMemberId: member.id,
      });
      if (!cancelled) return notFound(c);
      return c.json({ completion: completionView(cancelled) }, 200);
    });
}

export type { Schedule };
