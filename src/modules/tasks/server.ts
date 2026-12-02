/**
 * Tâches côté serveur : lecture d'Aujourd'hui (règles pures appliquées ici, ADR 0015), validation
 * idempotente par identifiant client, annulation limitée au jour du foyer, activité d'une tâche,
 * suppression douce restaurable, et services d'écriture utilisés par le seed, le formulaire et l'API
 * (`POST /tasks`, `PATCH /tasks/:id`).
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
  NewTaskInput,
  TaskPatchInput,
  taskState,
  TASK_ACTIVITY_LIMIT,
  validateTaskDraft,
  type Completion,
  type CompletionView,
  type NewTask,
  type Schedule,
  type ActivityEntryView,
  type Task,
  type TaskActivityPayload,
  type TaskDraft,
  type TaskInputFailure,
  type TaskMemberView,
  type TasksPayload,
  type TaskView,
  type Weights,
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
      readonly reason: "invalid_owner" | TaskInputFailure;
    };

const normalizedNotes = (value: string | null | undefined): string | undefined => {
  const notes = value?.trim() ?? "";
  return notes.length === 0 ? undefined : notes;
};

function taskFromInput(
  owner: NonNullable<ReturnType<Storage["findMember"]>>,
  clock: Clock,
  input: CreateTaskInput,
): Task {
  const today = localDay(clock(), owner.household.timeZone);
  const startDate = input.startDate ?? input.scheduleEffectiveFrom ?? today;
  const notes = normalizedNotes(input.notes);
  return {
    id: input.id ?? crypto.randomUUID(),
    householdId: owner.household.id,
    ownerId: input.ownerId,
    title: input.title.trim(),
    emoji: input.emoji,
    kind: input.kind,
    ...(notes === undefined ? {} : { notes }),
    ...(input.schedule ? { schedule: input.schedule } : {}),
    startDate,
    scheduleEffectiveFrom: input.scheduleEffectiveFrom ?? today,
    ...(input.maxDelayDays === undefined ? {} : { maxDelayDays: input.maxDelayDays }),
    ...(input.dueDate === undefined ? {} : { dueDate: input.dueDate }),
    trigger: input.trigger,
    weights: input.weights,
    createdAt: input.createdAt ?? clock(),
  };
}

/** Crée une tâche en validant sa forme ; les jours manquants sont ceux du foyer, à l'instant reçu. */
export function createTask(
  storage: Pick<Storage, "findMember" | "createTask">,
  clock: Clock,
  input: CreateTaskInput,
): CreateTaskResult {
  const owner = storage.findMember(input.ownerId);
  if (!owner) return { ok: false, reason: "invalid_owner" };
  const task = taskFromInput(owner, clock, input);
  const issue = validateTaskDraft(task);
  if (issue) return { ok: false, reason: issue };
  storage.createTask(task);
  return { ok: true, task };
}

export type UpdateTaskResult =
  | { readonly ok: true; readonly task: Task }
  | {
      readonly ok: false;
      readonly reason: "invalid_owner" | "kind_immutable" | TaskInputFailure;
    };

const hasOwn = (value: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);

const orUndefined = <T>(value: T | null | undefined): T | undefined => value ?? undefined;

/** Clé comparable d'un rythme : deux rythmes identiques gardent la date d'effet. */
function scheduleKey(schedule: Schedule | undefined): string {
  if (!schedule) return "none";
  return schedule.kind === "weekdays"
    ? `weekdays:${[...new Set(schedule.weekdays)].toSorted((a, b) => a - b).join(",")}`
    : `interval:${schedule.days}`;
}

type PatchFields = {
  readonly schedule: Schedule | undefined;
  readonly startDate: Temporal.PlainDate;
  readonly maxDelayDays: number | undefined;
  readonly dueDate: Temporal.PlainDate | undefined;
  readonly notes: string | undefined;
};

function patchedSchedule(task: Task, patch: TaskPatchInput): Schedule | undefined {
  if (!hasOwn(patch, "schedule")) return task.schedule;
  return orUndefined(patch.schedule as Schedule | null | undefined);
}

function patchedStartDate(task: Task, patch: TaskPatchInput): Temporal.PlainDate {
  if (!hasOwn(patch, "startDate") || patch.startDate === null || patch.startDate === undefined) {
    return task.startDate;
  }
  return Temporal.PlainDate.from(patch.startDate);
}

function patchedMaxDelay(task: Task, patch: TaskPatchInput): number | undefined {
  if (!hasOwn(patch, "maxDelayDays")) return task.maxDelayDays;
  return orUndefined(patch.maxDelayDays);
}

function patchedDueDate(task: Task, patch: TaskPatchInput): Temporal.PlainDate | undefined {
  if (!hasOwn(patch, "dueDate")) return task.dueDate;
  if (patch.dueDate === null || patch.dueDate === undefined) return undefined;
  return Temporal.PlainDate.from(patch.dueDate);
}

function patchedNotes(task: Task, patch: TaskPatchInput): string | undefined {
  if (!hasOwn(patch, "notes")) return task.notes;
  return normalizedNotes(patch.notes);
}

function patchFields(task: Task, patch: TaskPatchInput): PatchFields {
  return {
    schedule: patchedSchedule(task, patch),
    startDate: patchedStartDate(task, patch),
    maxDelayDays: patchedMaxDelay(task, patch),
    dueDate: patchedDueDate(task, patch),
    notes: patchedNotes(task, patch),
  };
}

type PatchOwner =
  | { readonly ok: true; readonly ownerId: string }
  | { readonly ok: false; readonly reason: "invalid_owner" };

/** L'owner d'un patch doit être un membre actif du même foyer ; absent, il reste inchangé. */
function patchOwner(
  storage: Pick<Storage, "findMember">,
  task: Task,
  patch: TaskPatchInput,
): PatchOwner {
  if (patch.ownerId === undefined) return { ok: true, ownerId: task.ownerId };
  const owner = storage.findMember(patch.ownerId);
  if (!owner || owner.household.id !== task.householdId) {
    return { ok: false, reason: "invalid_owner" };
  }
  return { ok: true, ownerId: patch.ownerId };
}

function draftOf(task: Task, patch: TaskPatchInput, fields: PatchFields): TaskDraft {
  return {
    title: patch.title ?? task.title,
    emoji: patch.emoji ?? task.emoji,
    kind: task.kind,
    weights: (patch.weights as Weights | undefined) ?? task.weights,
    ...(fields.notes === undefined ? {} : { notes: fields.notes }),
    ...(fields.schedule === undefined ? {} : { schedule: fields.schedule }),
    ...(fields.maxDelayDays === undefined ? {} : { maxDelayDays: fields.maxDelayDays }),
    ...(fields.dueDate === undefined ? {} : { dueDate: fields.dueDate }),
  };
}

/** La date d'effet ne bouge que si le rythme change, ou si l'intervalle change de départ. */
function effectiveFrom(
  task: Task,
  fields: PatchFields,
  now: Temporal.Instant,
  timeZone: string,
): Temporal.PlainDate {
  // La date de départ n'ordonne que l'intervalle ; sur une routine à jours fixes ou sans rythme,
  // la modifier ne doit pas déplacer la date d'effet du rythme.
  const startDateChanged =
    fields.schedule?.kind === "interval" && !fields.startDate.equals(task.startDate);
  const rhythmChanged =
    scheduleKey(fields.schedule) !== scheduleKey(task.schedule) || startDateChanged;
  return rhythmChanged ? localDay(now, timeZone) : task.scheduleEffectiveFrom;
}

/** Les champs facultatifs d'un patch, absents quand ils n'ont pas été fournis. */
function optionalTaskFields(fields: PatchFields) {
  return {
    ...(fields.schedule === undefined ? {} : { schedule: fields.schedule }),
    ...(fields.maxDelayDays === undefined ? {} : { maxDelayDays: fields.maxDelayDays }),
    ...(fields.dueDate === undefined ? {} : { dueDate: fields.dueDate }),
    ...(fields.notes === undefined ? {} : { notes: fields.notes }),
  };
}

/**
 * La date de départ d'un patch : une bascule vers l'intervalle sans date explicite s'ancre sur
 * aujourd'hui, comme une création ; les autres cas gardent la date calculée.
 */
function resolveStartDate(
  task: Task,
  patch: TaskPatchInput,
  fields: PatchFields,
  now: Temporal.Instant,
  timeZone: string,
): Temporal.PlainDate {
  const explicit =
    hasOwn(patch, "startDate") && patch.startDate !== null && patch.startDate !== undefined;
  const switchesToInterval =
    fields.schedule?.kind === "interval" && task.schedule?.kind !== "interval";
  return switchesToInterval && !explicit ? localDay(now, timeZone) : fields.startDate;
}

function taskWithPatch(
  task: Task,
  patch: TaskPatchInput,
  draft: TaskDraft,
  fields: PatchFields,
  ownerId: string,
  now: Temporal.Instant,
  timeZone: string,
): Task {
  return {
    id: task.id,
    householdId: task.householdId,
    ownerId,
    title: draft.title.trim(),
    emoji: draft.emoji,
    kind: task.kind,
    startDate: fields.startDate,
    scheduleEffectiveFrom: effectiveFrom(task, fields, now, timeZone),
    trigger: patch.trigger ?? task.trigger,
    weights: draft.weights,
    createdAt: task.createdAt,
    ...optionalTaskFields(fields),
    ...(task.deletedAt === undefined ? {} : { deletedAt: task.deletedAt }),
  };
}

/**
 * Applique une modification partielle : seuls les champs présents changent, `null` efface un champ
 * optionnel. Le type est immuable ; un nouveau rythme (ou une nouvelle date de départ) réinitialise
 * `scheduleEffectiveFrom` à aujourd'hui dans le fuseau du foyer, comme à la création.
 */
export function updateTask(
  storage: Pick<Storage, "findMember" | "updateTask">,
  clock: Clock,
  timeZone: string,
  task: Task,
  patch: TaskPatchInput,
): UpdateTaskResult {
  if (patch.kind !== undefined && patch.kind !== task.kind) {
    return { ok: false, reason: "kind_immutable" };
  }
  const owner = patchOwner(storage, task, patch);
  if (!owner.ok) return { ok: false, reason: owner.reason };
  const now = clock();
  const fields = patchFields(task, patch);
  const resolvedFields = {
    ...fields,
    startDate: resolveStartDate(task, patch, fields, now, timeZone),
  };
  const draft = draftOf(task, patch, resolvedFields);
  const issue = validateTaskDraft(draft);
  if (issue) return { ok: false, reason: issue };
  const updated = taskWithPatch(task, patch, draft, resolvedFields, owner.ownerId, now, timeZone);
  storage.updateTask(updated);
  return { ok: true, task: updated };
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
    notes: task.notes ?? null,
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
const invalidTask = (c: Context, reason: string) => c.json({ error: reason }, 400);

/** Le corps validé de `POST /api/tasks`, complété par les défauts du domaine. */
function createInputFromBody(input: NewTaskInput, ownerId: string): CreateTaskInput {
  const notes = orUndefined(input.notes);
  const schedule = orUndefined(input.schedule as Schedule | null | undefined);
  const startDate = input.startDate ? Temporal.PlainDate.from(input.startDate) : undefined;
  const maxDelayDays = orUndefined(input.maxDelayDays);
  const dueDate = input.dueDate ? Temporal.PlainDate.from(input.dueDate) : undefined;
  return {
    ownerId,
    title: input.title,
    emoji: input.emoji,
    kind: input.kind,
    trigger: input.trigger ?? "manual",
    weights: (input.weights as Weights | undefined) ?? { execution: 2, thinking: 2 },
    ...(notes === undefined ? {} : { notes }),
    ...(schedule === undefined ? {} : { schedule }),
    ...(startDate === undefined ? {} : { startDate }),
    ...(maxDelayDays === undefined ? {} : { maxDelayDays }),
    ...(dueDate === undefined ? {} : { dueDate }),
  };
}

/** Une tâche fraîchement écrite, rendue seule dans le contrat JSON. */
function viewOf(storage: Storage, task: Task, timeZone: string, now: Temporal.Instant): TaskView {
  const names = new Map(
    storage.listMembersIncludingRemoved(task.householdId).map((member) => [member.id, member.name]),
  );
  return taskView(task, storage.listTaskCompletions(task.householdId), now, timeZone, names);
}

/** Routes des tâches, montées sous `/api` par `src/server/app.ts`. */
export function tasksRoutes(deps: AuthDeps) {
  const { storage, clock } = deps;

  return (
    new Hono()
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

      .post("/tasks", jsonBody(NewTaskInput), (c) => {
        const member = currentMember(c, deps);
        if (!member) return unauthorized(c);
        const found = storage.findMember(member.id);
        if (!found) return unauthorized(c);
        const input = c.req.valid("json");
        const ownerId = input.ownerId ?? member.id;
        const owner = storage.findMember(ownerId);
        if (!owner || owner.household.id !== member.householdId) {
          return invalidTask(c, "invalid_owner");
        }
        const created = createTask(storage, clock, createInputFromBody(input, ownerId));
        if (!created.ok) return invalidTask(c, created.reason);
        const now = clock();
        return c.json({ task: viewOf(storage, created.task, owner.household.timeZone, now) }, 201);
      })

      .patch("/tasks/:id", jsonBody(TaskPatchInput), (c) => {
        const member = currentMember(c, deps);
        if (!member) return unauthorized(c);
        const found = storage.findMember(member.id);
        if (!found) return unauthorized(c);
        const task = storage.findTask(c.req.param("id"));
        if (!task || task.householdId !== member.householdId) return notFound(c);
        const updated = updateTask(
          storage,
          clock,
          found.household.timeZone,
          task,
          c.req.valid("json"),
        );
        if (!updated.ok) return invalidTask(c, updated.reason);
        return c.json(
          { task: viewOf(storage, updated.task, found.household.timeZone, clock()) },
          200,
        );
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
      })

      // ── Fiche tâche : activité et suppression douce ──
      .get("/tasks/:id/activity", (c) => {
        const member = currentMember(c, deps);
        if (!member) return unauthorized(c);
        const found = storage.findMember(member.id);
        if (!found) return unauthorized(c);
        const task = storage.findTask(c.req.param("id"));
        if (!task || task.householdId !== found.household.id) return notFound(c);
        const payload: TaskActivityPayload = taskActivity(
          storage,
          task,
          clock(),
          found.household.timeZone,
        );
        return c.json(payload, 200);
      })

      .delete("/tasks/:id", (c) => {
        const member = currentMember(c, deps);
        if (!member) return unauthorized(c);
        const task = storage.findTaskIncludingDeleted(c.req.param("id"));
        if (!task || task.householdId !== member.householdId) return notFound(c);
        const deleted = storage.softDeleteTask(task.id, clock());
        if (!deleted) return notFound(c);
        return c.json({ task: deletionView(deleted) }, 200);
      })

      .post("/tasks/:id/restore", (c) => {
        const member = currentMember(c, deps);
        if (!member) return unauthorized(c);
        const task = storage.findTaskIncludingDeleted(c.req.param("id"));
        if (!task || task.householdId !== member.householdId) return notFound(c);
        const restored = storage.restoreTask(task.id);
        if (!restored) return notFound(c);
        return c.json({ task: deletionView(restored) }, 200);
      })
  );
}

const deletionView = (task: Task) => ({
  id: task.id,
  deletedAt: task.deletedAt?.toString() ?? null,
});

/**
 * Les dernières validations d'une tâche (annulées comprises), avec le membre qui a validé ou
 * annulé, même retiré du foyer : l'activité ne perd jamais un nom.
 */
function taskActivity(
  storage: Storage,
  task: Task,
  now: Temporal.Instant,
  timeZone: string,
): TaskActivityPayload {
  const members = new Map(
    storage
      .listMembersIncludingRemoved(task.householdId)
      .map((member) => [member.id, memberView(member)]),
  );
  const memberOf = (id: string): TaskMemberView =>
    members.get(id) ?? { id, name: "?", tint: 1, avatar: null, removed: true };
  const entries = storage
    .listTaskActivity(task.id, TASK_ACTIVITY_LIMIT)
    .map((completion): ActivityEntryView => ({
      id: completion.id,
      completedAt: completion.completedAt.toString(),
      completedBy: memberOf(completion.completedByMemberId),
      isHelp: completion.isHelp,
      cancelledAt: completion.cancelledAt?.toString() ?? null,
      cancelledBy:
        completion.cancelledByMemberId === undefined
          ? null
          : memberOf(completion.cancelledByMemberId),
      cancellable:
        completion.cancelledAt === undefined && canCancelCompletion(completion, now, timeZone),
    }));
  return {
    taskId: task.id,
    today: localDay(now, timeZone).toString(),
    timeZone,
    entries,
  };
}

export type { Schedule };
