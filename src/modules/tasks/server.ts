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
import type { StoredMember, StoredStepCheck, Storage } from "../storage/server";
import {
  canCancelCompletion,
  checkStep,
  CompleteInput,
  coverageBeforeDay,
  formatDayLabel,
  localDay,
  NewTaskInput,
  planStepUncheck,
  STEP_DELAY_DEFAULT_MINUTES,
  stepCycle,
  stepProgress,
  TaskPatchInput,
  taskStateWithSteps,
  TASK_ACTIVITY_LIMIT,
  validateTaskDraft,
  type Completion,
  type CompletionView,
  type NewTask,
  type Schedule,
  type ActivityEntryView,
  type StepCheck,
  type StepCheckView,
  type StepDraft,
  type StepView,
  type Task,
  type TaskActivityPayload,
  type TaskCycleView,
  type TaskDraft,
  type TaskInputFailure,
  type TaskMemberView,
  type TaskState,
  type TaskStep,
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
      readonly reason: "invalid_owner" | "invalid_step_owner" | TaskInputFailure;
    };

type StepsResult =
  | { readonly ok: true; readonly steps: readonly TaskStep[] }
  | { readonly ok: false; readonly reason: "invalid_step_owner" };

/** Normalise les étapes saisies : position = ordre, délai par défaut, owner actif du foyer. */
function normalizeSteps(
  storage: Pick<Storage, "findMember">,
  householdId: string,
  drafts: readonly StepDraft[],
  existingIds: ReadonlySet<string> = new Set(),
): StepsResult {
  const steps: TaskStep[] = [];
  const used = new Set<string>();
  for (const [index, draft] of drafts.entries()) {
    const owner = storage.findMember(draft.ownerId);
    if (!owner || owner.household.id !== householdId) {
      return { ok: false, reason: "invalid_step_owner" };
    }
    const id =
      draft.id && existingIds.has(draft.id) && !used.has(draft.id) ? draft.id : crypto.randomUUID();
    used.add(id);
    steps.push({
      id,
      position: index + 1,
      label: draft.label.trim(),
      ownerId: draft.ownerId,
      delayMinutes: draft.delayMinutes ?? STEP_DELAY_DEFAULT_MINUTES,
    });
  }
  return { ok: true, steps };
}

const normalizedNotes = (value: string | null | undefined): string | undefined => {
  const notes = value?.trim() ?? "";
  return notes.length === 0 ? undefined : notes;
};

function taskOptionalFields(
  input: CreateTaskInput,
  steps: readonly TaskStep[],
): Pick<Task, "notes" | "schedule" | "maxDelayDays" | "dueDate" | "steps"> {
  const notes = normalizedNotes(input.notes);
  return {
    ...(notes === undefined ? {} : { notes }),
    ...(input.schedule ? { schedule: input.schedule } : {}),
    ...(input.maxDelayDays === undefined ? {} : { maxDelayDays: input.maxDelayDays }),
    ...(input.dueDate === undefined ? {} : { dueDate: input.dueDate }),
    ...(steps.length === 0 ? {} : { steps }),
  };
}

function taskFromInput(
  owner: NonNullable<ReturnType<Storage["findMember"]>>,
  clock: Clock,
  input: CreateTaskInput,
  steps: readonly TaskStep[],
): Task {
  const now = clock();
  const today = localDay(now, owner.household.timeZone);
  return {
    id: input.id ?? crypto.randomUUID(),
    householdId: owner.household.id,
    ownerId: input.ownerId,
    title: input.title.trim(),
    emoji: input.emoji,
    kind: input.kind,
    startDate: input.startDate ?? input.scheduleEffectiveFrom ?? today,
    scheduleEffectiveFrom: input.scheduleEffectiveFrom ?? today,
    ...taskOptionalFields(input, steps),
    trigger: input.trigger,
    weights: input.weights,
    createdAt: input.createdAt ?? now,
  };
}

/** Crée une tâche en validant sa forme ; les jours manquants sont ceux du foyer, à l'instant reçu. */
export function createTask(
  storage: Pick<Storage, "findMember" | "createTask" | "setTaskSteps">,
  clock: Clock,
  input: CreateTaskInput,
): CreateTaskResult {
  const owner = storage.findMember(input.ownerId);
  if (!owner) return { ok: false, reason: "invalid_owner" };
  const normalized = normalizeSteps(storage, owner.household.id, input.steps ?? []);
  if (!normalized.ok) return { ok: false, reason: normalized.reason };
  const task = taskFromInput(owner, clock, input, normalized.steps);
  const issue = validateTaskDraft(task);
  if (issue) return { ok: false, reason: issue };
  storage.createTask(task);
  if (normalized.steps.length > 0) {
    storage.setTaskSteps(task.id, task.householdId, normalized.steps);
  }
  return { ok: true, task };
}

export type UpdateTaskResult =
  | { readonly ok: true; readonly task: Task }
  | {
      readonly ok: false;
      readonly reason: "invalid_owner" | "invalid_step_owner" | "kind_immutable" | TaskInputFailure;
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
  /** `undefined` : la liste d'étapes ne change pas. */
  readonly steps: readonly TaskStep[] | undefined;
  readonly stepsChanged: boolean;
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

function patchFields(
  storage: Pick<Storage, "findMember">,
  task: Task,
  patch: TaskPatchInput,
  existingSteps: readonly TaskStep[],
): PatchFields | { readonly ok: false; readonly reason: "invalid_step_owner" } {
  const fields = {
    schedule: patchedSchedule(task, patch),
    startDate: patchedStartDate(task, patch),
    maxDelayDays: patchedMaxDelay(task, patch),
    dueDate: patchedDueDate(task, patch),
    notes: patchedNotes(task, patch),
  };
  if (!hasOwn(patch, "steps")) {
    return { ...fields, steps: undefined, stepsChanged: false };
  }
  const drafts = (patch.steps ?? []) as readonly StepDraft[];
  const existingIds = new Set(existingSteps.map((step) => step.id));
  const normalized = normalizeSteps(storage, task.householdId, drafts, existingIds);
  if (!normalized.ok) return normalized;
  const before = existingSteps.map((step) => step.id).join(",");
  const after = normalized.steps.map((step) => step.id).join(",");
  return {
    ...fields,
    steps: normalized.steps,
    stepsChanged: before !== after,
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
    ...(fields.steps === undefined ? {} : { steps: fields.steps }),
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

function patchStepFields(
  task: Task,
  fields: PatchFields,
): { readonly steps?: readonly TaskStep[] | undefined } {
  if (fields.steps !== undefined) {
    return fields.steps.length === 0 ? {} : { steps: fields.steps };
  }
  return task.steps === undefined ? {} : { steps: task.steps };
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
    ...patchStepFields(task, fields),
    ...(task.deletedAt === undefined ? {} : { deletedAt: task.deletedAt }),
  };
}

/**
 * Applique une modification partielle : seuls les champs présents changent, `null` efface un champ
 * optionnel. Le type est immuable ; un nouveau rythme (ou une nouvelle date de départ) réinitialise
 * `scheduleEffectiveFrom` à aujourd'hui dans le fuseau du foyer, comme à la création.
 */
export function updateTask(
  storage: Pick<
    Storage,
    "findMember" | "updateTask" | "listTaskStepsByTask" | "setTaskSteps" | "resetTaskStepChecks"
  >,
  clock: Clock,
  timeZone: string,
  task: Task,
  patch: TaskPatchInput,
  actorId: string,
): UpdateTaskResult {
  if (patch.kind !== undefined && patch.kind !== task.kind) {
    return { ok: false, reason: "kind_immutable" };
  }
  const owner = patchOwner(storage, task, patch);
  if (!owner.ok) return { ok: false, reason: owner.reason };
  const existingSteps = storage.listTaskStepsByTask(task.id);
  const fields = patchFields(storage, task, patch, existingSteps);
  if ("ok" in fields) return { ok: false, reason: fields.reason };
  const now = clock();
  const resolvedFields = {
    ...fields,
    startDate: resolveStartDate(task, patch, fields, now, timeZone),
  };
  const draft = draftOf(task, patch, resolvedFields);
  const issue = validateTaskDraft(draft);
  if (issue) return { ok: false, reason: issue };
  const updated = taskWithPatch(task, patch, draft, resolvedFields, owner.ownerId, now, timeZone);
  storage.updateTask(updated);
  if (fields.steps !== undefined) {
    storage.setTaskSteps(task.id, task.householdId, fields.steps);
    if (fields.stepsChanged) {
      storage.resetTaskStepChecks(task.id, now, actorId);
    }
  }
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

export type RecordStepCheckResult =
  | { readonly ok: true; readonly completed: boolean }
  | {
      readonly ok: false;
      readonly reason: "task_not_found" | "member_not_found" | "step_not_found" | "check_exists";
    };

/** Coche une étape pour le seed et les services : mêmes règles que `POST …/check`. */
export function recordStepCheck(
  storage: Pick<
    Storage,
    | "findTask"
    | "findMember"
    | "listTaskStepsByTask"
    | "listTaskStepChecksByTask"
    | "listTaskCompletions"
    | "findTaskStepCheck"
    | "addTaskStepCheck"
    | "addTaskCompletion"
  >,
  taskId: string,
  memberId: string,
  input: { readonly id: string; readonly stepId: string; readonly at: Temporal.Instant },
): RecordStepCheckResult {
  const task = storage.findTask(taskId);
  if (!task) return { ok: false, reason: "task_not_found" };
  const member = storage.findMember(memberId);
  if (!member || member.household.id !== task.householdId) {
    return { ok: false, reason: "member_not_found" };
  }
  const existing = storage.findTaskStepCheck(input.id);
  if (existing) {
    return existing.taskId === task.id
      ? { ok: true, completed: false }
      : { ok: false, reason: "check_exists" };
  }
  const steps = storage.listTaskStepsByTask(task.id);
  if (!steps.some((step) => step.id === input.stepId)) {
    return { ok: false, reason: "step_not_found" };
  }
  const checks = storage.listTaskStepChecksByTask(task.id);
  const completions = storage
    .listTaskCompletions(task.householdId)
    .filter((completion) => completion.taskId === task.id);
  const plan = checkStep({
    steps,
    checks,
    completions,
    stepId: input.stepId,
    memberId,
    at: input.at,
    checkId: input.id,
    timeZone: member.household.timeZone,
    today: localDay(input.at, member.household.timeZone),
    taskOwnerId: task.ownerId,
  });
  if (!plan.ok) return { ok: false, reason: plan.reason };
  for (const entry of plan.added) {
    storage.addTaskStepCheck({
      ...entry,
      householdId: task.householdId,
      taskId: task.id,
    });
  }
  if (plan.completion) {
    storage.addTaskCompletion({
      ...plan.completion,
      householdId: task.householdId,
      taskId: task.id,
    });
  }
  return { ok: true, completed: plan.completesTask };
}

const completionView = (completion: Completion): CompletionView => ({
  id: completion.id,
  householdId: completion.householdId,
  taskId: completion.taskId,
  completedByMemberId: completion.completedByMemberId,
  completedAt: completion.completedAt.toString(),
  isHelp: completion.isHelp,
  cycleId: completion.cycleId ?? null,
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

const stateView = (state: TaskState) => ({
  isDue: state.isDue,
  isOverdue: state.isOverdue,
  isTomorrow: state.isTomorrow,
  isDoneToday: state.isDoneToday,
  section: state.section,
  reason: state.reason,
  nextOccurrence: state.nextOccurrence?.toString() ?? null,
  maxDueDate: state.maxDueDate?.toString() ?? null,
});

const stepView = (step: TaskStep): StepView => ({
  id: step.id,
  position: step.position,
  label: step.label,
  ownerId: step.ownerId,
  delayMinutes: step.delayMinutes,
});

const stepCheckView = (check: StepCheck): StepCheckView => ({
  id: check.id,
  cycleId: check.cycleId,
  stepId: check.stepId,
  checkedByMemberId: check.checkedByMemberId,
  checkedAt: check.checkedAt.toString(),
  isHelp: check.isHelp,
  uncheckedAt: check.uncheckedAt?.toString() ?? null,
  uncheckedByMemberId: check.uncheckedByMemberId ?? null,
});

function cycleViewOf(
  steps: readonly TaskStep[],
  stepChecks: readonly StepCheck[],
  completions: readonly Completion[],
  now: Temporal.Instant,
): TaskCycleView | null {
  const cycle = stepCycle(steps, stepChecks, completions);
  if (!cycle) return null;
  const progress = stepProgress(steps, stepChecks, completions, now);
  return {
    id: cycle.id,
    done: cycle.done,
    total: cycle.total,
    currentStepId: cycle.currentStep?.id ?? null,
    isLate: progress.isLate,
    completed: cycle.completed,
  };
}

const checksOfCycle = (
  stepChecks: readonly StepCheck[],
  cycle: TaskCycleView | null,
): readonly StepCheck[] => (cycle ? stepChecks.filter((check) => check.cycleId === cycle.id) : []);

const taskView = (
  task: Task,
  completions: readonly Completion[],
  steps: readonly TaskStep[],
  stepChecks: readonly StepCheck[],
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
  const withSteps: Task = steps.length === 0 ? task : { ...task, steps };
  const ordered = [...steps].toSorted((a, b) => a.position - b.position);
  const cycleView = cycleViewOf(ordered, stepChecks, own, now);
  const visibleChecks = checksOfCycle(stepChecks, cycleView);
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
    steps: ordered.map(stepView),
    stepChecks: visibleChecks.map(stepCheckView),
    cycle: cycleView,
    createdAt: task.createdAt.toString(),
    lastCompletion: last ? completionView(last) : null,
    todayCompletions: todayCompletions.map(completionView),
    priorCoveredThrough: priorCoveredThrough?.toString() ?? null,
    state: stateView(
      taskStateWithSteps(withSteps, now, timeZone, names, {
        completions: own,
        stepChecks: visibleChecks,
      }),
    ),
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

/** Les champs facultatifs du corps, absents quand ils ne sont pas fournis. */
function createExtras(
  input: NewTaskInput,
): Pick<
  CreateTaskInput,
  "notes" | "schedule" | "startDate" | "maxDelayDays" | "dueDate" | "steps"
> {
  const notes = orUndefined(input.notes);
  const schedule = orUndefined(input.schedule as Schedule | null | undefined);
  const startDate = input.startDate ? Temporal.PlainDate.from(input.startDate) : undefined;
  const maxDelayDays = orUndefined(input.maxDelayDays);
  const dueDate = input.dueDate ? Temporal.PlainDate.from(input.dueDate) : undefined;
  return {
    ...(notes === undefined ? {} : { notes }),
    ...(schedule === undefined ? {} : { schedule }),
    ...(startDate === undefined ? {} : { startDate }),
    ...(maxDelayDays === undefined ? {} : { maxDelayDays }),
    ...(dueDate === undefined ? {} : { dueDate }),
    ...(input.steps === undefined ? {} : { steps: input.steps }),
  };
}

/** Le corps validé de `POST /api/tasks`, complété par les défauts du domaine. */
function createInputFromBody(input: NewTaskInput, ownerId: string): CreateTaskInput {
  return {
    ownerId,
    title: input.title,
    emoji: input.emoji,
    kind: input.kind,
    trigger: input.trigger ?? "manual",
    weights: (input.weights as Weights | undefined) ?? { execution: 2, thinking: 2 },
    ...createExtras(input),
  };
}

/** Une tâche fraîchement écrite, rendue seule dans le contrat JSON. */
function viewOf(storage: Storage, task: Task, timeZone: string, now: Temporal.Instant): TaskView {
  const names = new Map(
    storage.listMembersIncludingRemoved(task.householdId).map((member) => [member.id, member.name]),
  );
  return taskView(
    task,
    storage.listTaskCompletions(task.householdId),
    storage.listTaskStepsByTask(task.id),
    storage.listTaskStepChecksByTask(task.id),
    now,
    timeZone,
    names,
  );
}

type StepCheckPrepared = {
  readonly task: Task;
  readonly found: NonNullable<ReturnType<Storage["findMember"]>>;
  readonly steps: readonly TaskStep[];
  readonly existing: StoredStepCheck | undefined;
  readonly id: string;
  readonly now: Temporal.Instant;
  readonly stepId: string;
};

/** Session, tâche, étape et rejeu : ce qui se vérifie avant de cocher. */
function prepareStepCheck(
  c: Context,
  deps: AuthDeps,
  taskId: string,
  stepId: string,
  input: { readonly id: string },
): StepCheckPrepared | Response {
  const { storage, clock } = deps;
  const member = currentMember(c, deps);
  if (!member) return unauthorized(c);
  const task = storage.findTask(taskId);
  if (!task || task.householdId !== member.householdId) return notFound(c);
  const found = storage.findMember(member.id);
  if (!found) return unauthorized(c);
  const existing = storage.findTaskStepCheck(input.id);
  return {
    task,
    found,
    steps: storage.listTaskStepsByTask(task.id),
    existing,
    id: input.id,
    now: clock(),
    stepId,
  };
}

/** Applique le plan de coche (cascade + validation) puis rend la tâche à jour. */
function applyStepCheck(
  storage: Storage,
  task: Task,
  plan: ReturnType<typeof checkStep> & { readonly ok: true },
): void {
  for (const entry of plan.added) {
    storage.addTaskStepCheck({
      ...entry,
      householdId: task.householdId,
      taskId: task.id,
    });
  }
  if (plan.completion) {
    storage.addTaskCompletion({
      ...plan.completion,
      householdId: task.householdId,
      taskId: task.id,
    });
  }
}

/** Coche une étape : cascade avant, validation du cycle sur la dernière, rejeu idempotent. */
function checkStepRoute(
  c: Context,
  deps: AuthDeps,
  taskId: string,
  stepId: string,
  input: { readonly id: string },
) {
  const { storage } = deps;
  const prepared = prepareStepCheck(c, deps, taskId, stepId, input);
  if (prepared instanceof Response) return prepared;
  const { task, found, steps, existing, id, now } = prepared;
  if (existing) {
    return existing.taskId === task.id
      ? c.json({ task: viewOf(storage, task, found.household.timeZone, now) }, 200)
      : c.json({ error: "check_exists" } as const, 409);
  }
  if (!steps.some((step) => step.id === stepId)) return notFound(c);
  const plan = checkStep({
    steps,
    checks: storage.listTaskStepChecksByTask(task.id),
    completions: storage
      .listTaskCompletions(task.householdId)
      .filter((completion) => completion.taskId === task.id),
    stepId,
    memberId: found.member.id,
    at: now,
    checkId: id,
    timeZone: found.household.timeZone,
    today: localDay(now, found.household.timeZone),
    taskOwnerId: task.ownerId,
  });
  if (!plan.ok) return notFound(c);
  applyStepCheck(storage, task, plan);
  return c.json(
    { task: viewOf(storage, task, found.household.timeZone, now) },
    plan.added.length > 0 ? 201 : 200,
  );
}

/** Refus d'annulation d'une validation : cycle lié aux étapes, ou jour passé. */
function cancelBlockedReason(
  completion: Completion,
  now: Temporal.Instant,
  timeZone: string,
): "completion_linked_to_steps" | "completion_not_today" | undefined {
  if (completion.cycleId !== undefined) return "completion_linked_to_steps";
  return canCancelCompletion(completion, now, timeZone) ? undefined : "completion_not_today";
}

/**
 * Annule une validation du jour. Une validation de cycle s'annule en décochant son étape
 * (ADR 0015), pas ici : sinon un cycle complet resterait sans validation.
 */
function cancelCompletionRoute(
  c: Context,
  deps: AuthDeps,
  taskId: string,
  completionId: string,
): Response {
  const { storage, clock } = deps;
  const member = currentMember(c, deps);
  if (!member) return unauthorized(c);
  const task = storage.findTask(taskId);
  if (!task || task.householdId !== member.householdId) return notFound(c);
  const completion = storage.findTaskCompletion(completionId);
  if (!completion || completion.taskId !== task.id) return notFound(c);
  if (completion.cancelledAt !== undefined) {
    return c.json({ completion: completionView(completion) }, 200);
  }
  const now = clock();
  const found = storage.findMember(member.id);
  if (!found) return unauthorized(c);
  const blocked = cancelBlockedReason(completion, now, found.household.timeZone);
  if (blocked !== undefined) return c.json({ error: blocked }, 409);
  const cancelled = storage.cancelTaskCompletion({
    completionId: completion.id,
    cancelledAt: now,
    cancelledByMemberId: member.id,
  });
  if (!cancelled) return notFound(c);
  return c.json({ completion: completionView(cancelled) }, 200);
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
        const steps = storage.listTaskSteps(found.household.id);
        const stepChecks = storage.listTaskStepChecks(found.household.id);
        const members = storage.listMembersIncludingRemoved(found.household.id);
        const names = new Map(members.map((other) => [other.id, other.name]));
        const stepsByTask = new Map<string, TaskStep[]>();
        for (const step of steps) {
          const own = stepsByTask.get(step.taskId) ?? [];
          own.push(step);
          stepsByTask.set(step.taskId, own);
        }
        const checksByTask = new Map<string, StepCheck[]>();
        for (const check of stepChecks) {
          const own = checksByTask.get(check.taskId) ?? [];
          own.push(check);
          checksByTask.set(check.taskId, own);
        }
        const payload: TasksPayload = {
          now: now.toString(),
          today: today.toString(),
          todayLabel: formatDayLabel(today),
          timeZone,
          members: members.map(memberView),
          tasks: tasks.map((task) =>
            taskView(
              task,
              completions,
              stepsByTask.get(task.id) ?? [],
              checksByTask.get(task.id) ?? [],
              now,
              timeZone,
              names,
            ),
          ),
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
          member.id,
        );
        if (!updated.ok) return invalidTask(c, updated.reason);
        return c.json(
          { task: viewOf(storage, updated.task, found.household.timeZone, clock()) },
          200,
        );
      })

      .post("/tasks/:id/steps/:stepId/check", jsonBody(CompleteInput), (c) =>
        checkStepRoute(c, deps, c.req.param("id"), c.req.param("stepId"), c.req.valid("json")),
      )

      .post("/tasks/:id/steps/:stepId/uncheck", (c) => {
        const member = currentMember(c, deps);
        if (!member) return unauthorized(c);
        const task = storage.findTask(c.req.param("id"));
        if (!task || task.householdId !== member.householdId) return notFound(c);
        const stepId = c.req.param("stepId");
        const steps = storage.listTaskStepsByTask(task.id);
        const target = steps.find((step) => step.id === stepId);
        if (!target) return notFound(c);
        const now = clock();
        const found = storage.findMember(member.id);
        if (!found) return unauthorized(c);
        const checks = storage.listTaskStepChecksByTask(task.id);
        const completions = storage
          .listTaskCompletions(task.householdId)
          .filter((completion) => completion.taskId === task.id);
        const plan = planStepUncheck({
          steps,
          checks,
          completions,
          stepId,
          memberId: member.id,
          at: now,
          timeZone: found.household.timeZone,
          today: localDay(now, found.household.timeZone),
        });
        if (!plan.ok) {
          return plan.reason === "step_not_found"
            ? notFound(c)
            : c.json({ error: "completion_not_today" } as const, 409);
        }
        if (plan.cancelsCompletion) {
          storage.cancelTaskCompletion({
            completionId: plan.cancelsCompletion.id,
            cancelledAt: now,
            cancelledByMemberId: member.id,
          });
        }
        storage.uncheckTaskStepChecks({
          taskId: task.id,
          cycleId: plan.cycleId,
          stepIds: steps.filter((step) => step.position >= target.position).map((step) => step.id),
          uncheckedAt: now,
          uncheckedByMemberId: member.id,
        });
        return c.json({ task: viewOf(storage, task, found.household.timeZone, now) }, 200);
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

      .post("/tasks/:id/completions/:completionId/cancel", (c) =>
        cancelCompletionRoute(c, deps, c.req.param("id"), c.req.param("completionId")),
      )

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
  const steps = new Map(storage.listTaskStepsByTask(task.id).map((step) => [step.id, step.label]));
  const completionEntries = storage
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
        completion.cancelledAt === undefined &&
        completion.cycleId === undefined &&
        canCancelCompletion(completion, now, timeZone),
    }));
  const stepEntries = storage
    .listTaskStepChecksByTask(task.id)
    .flatMap((check): ActivityEntryView[] => {
      const label = steps.get(check.stepId) ?? "une étape retirée";
      const checked: ActivityEntryView = {
        id: `${check.id}:check`,
        completedAt: check.checkedAt.toString(),
        completedBy: memberOf(check.checkedByMemberId),
        isHelp: check.isHelp,
        cancelledAt: null,
        cancelledBy: null,
        cancellable: false,
        stepLabel: label,
        action: "checked",
      };
      if (check.uncheckedAt === undefined || check.uncheckedByMemberId === undefined) {
        return [checked];
      }
      return [
        checked,
        {
          id: `${check.id}:uncheck`,
          completedAt: check.uncheckedAt.toString(),
          completedBy: memberOf(check.uncheckedByMemberId),
          isHelp: false,
          cancelledAt: null,
          cancelledBy: null,
          cancellable: false,
          stepLabel: label,
          action: "unchecked",
        },
      ];
    });
  const entries = [...completionEntries, ...stepEntries]
    .toSorted(
      (a, b) =>
        Temporal.Instant.compare(
          Temporal.Instant.from(b.completedAt),
          Temporal.Instant.from(a.completedAt),
        ) || b.id.localeCompare(a.id),
    )
    .slice(0, TASK_ACTIVITY_LIMIT);
  return {
    taskId: task.id,
    today: localDay(now, timeZone).toString(),
    timeZone,
    entries,
  };
}

export type { Schedule };
