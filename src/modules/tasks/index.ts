/**
 * Domaine des tâches : modèle, rythme, état dérivé et raisons lisibles (spec §4.1–4.2, ADR 0015).
 * Aucune I/O, aucun `Date` : les jours sont des `Temporal.PlainDate` du fuseau du foyer, les
 * validations des `Temporal.Instant` immuables. Le serveur et le navigateur appliquent les mêmes
 * fonctions ; une annulation retire une validation de l'ensemble, donc l'état d'avant se recompose
 * exactement.
 */
import { z } from "zod";
import type { Tint } from "../household";

export type TaskKind = "recurring" | "once";
export type Trigger = "auto" | "manual";
/** Jour ISO : 1 = lundi … 7 = dimanche. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type Weight = 1 | 2 | 3;

export const MAX_INTERVAL_DAYS = 365;
export const MAX_DELAY_DAYS = 365;
export const TASK_TITLE_MAX = 80;
export const TASK_NOTES_MAX = 500;

/** Une routine séquentielle a 0 étape (routine simple) ou 2 à 10 étapes (spec §4.3). */
export const STEP_MIN = 2;
export const STEP_MAX = 10;
export const STEP_LABEL_MAX = 80;
/** Délai après l'étape précédente : 0 à 7 jours (0 = « dans la foulée », jamais en retard). */
export const STEP_DELAY_MAX_MINUTES = 10_080;
export const STEP_DELAY_DEFAULT_MINUTES = 60;

/** Sous-tâche ordonnée d'une routine séquentielle (`position` commence à 1). */
export type TaskStep = {
  readonly id: string;
  readonly position: number;
  readonly label: string;
  readonly ownerId: string;
  /** Minutes après la coche de l'étape précédente ; `0` = dans la foulée. */
  readonly delayMinutes: number;
};

/** Trace immuable d'une étape cochée (ADR 0015) ; `id` est généré par le client. */
export type StepCheck = {
  readonly id: string;
  readonly cycleId: string;
  readonly stepId: string;
  readonly checkedByMemberId: string;
  readonly checkedAt: Temporal.Instant;
  readonly isHelp: boolean;
  readonly uncheckedAt?: Temporal.Instant | undefined;
  readonly uncheckedByMemberId?: string | undefined;
};

/** Rythme : jours de semaine fixes, ou tous les N jours ancrés sur `Task.startDate`. */
export type Schedule =
  | { readonly kind: "weekdays"; readonly weekdays: readonly Weekday[] }
  | { readonly kind: "interval"; readonly days: number };

export type Weights = { readonly execution: Weight; readonly thinking: Weight };

/** Trace immuable d'une tâche faite (ADR 0015) ; `id` est généré par le client. */
export type Completion = {
  readonly id: string;
  readonly householdId: string;
  readonly taskId: string;
  readonly completedByMemberId: string;
  readonly completedAt: Temporal.Instant;
  readonly isHelp: boolean;
  /** Cycle dont la dernière étape a créé cette validation (ADR 0015). */
  readonly cycleId?: string | undefined;
  readonly cancelledAt?: Temporal.Instant | undefined;
  readonly cancelledByMemberId?: string | undefined;
};

export type Task = {
  readonly id: string;
  readonly householdId: string;
  readonly ownerId: string;
  readonly title: string;
  readonly emoji: string;
  readonly kind: TaskKind;
  readonly schedule?: Schedule | undefined;
  /** Date de départ du rythme (ancrage de « tous les N jours ») et de la première échéance. */
  readonly startDate: Temporal.PlainDate;
  /** Jour à partir duquel le rythme actuel s'applique (création ou dernière modification). */
  readonly scheduleEffectiveFrom: Temporal.PlainDate;
  readonly maxDelayDays?: number | undefined;
  /** Échéance d'une ponctuelle : à partir de ce jour, elle est due. */
  readonly dueDate?: Temporal.PlainDate | undefined;
  /** Précisions libres (≤ 500 caractères), absentes quand vides. */
  readonly notes?: string | undefined;
  /** Étapes ordonnées d'une routine séquentielle (0 ou 2 à 10). */
  readonly steps?: readonly TaskStep[] | undefined;
  readonly trigger: Trigger;
  readonly weights: Weights;
  readonly createdAt: Temporal.Instant;
  /** Suppression douce (ticket 4) : la tâche sort des vues, son activité reste. */
  readonly deletedAt?: Temporal.Instant | undefined;
};

// ── Jours et fuseau ────────────────────────────────────────────────────────────

/** Le jour calendaire de cet instant dans le fuseau du foyer. */
export function localDay(instant: Temporal.Instant, timeZone: string): Temporal.PlainDate {
  return instant.toZonedDateTimeISO(timeZone).toPlainDate();
}

const daysBetween = (from: Temporal.PlainDate, to: Temporal.PlainDate): number =>
  to.since(from, { largestUnit: "days" }).days;

const compareDays = (a: Temporal.PlainDate, b: Temporal.PlainDate): number =>
  Temporal.PlainDate.compare(a, b);

const sameDay = (a: Temporal.PlainDate, b: Temporal.PlainDate): boolean => compareDays(a, b) === 0;

const WEEKDAYS_FR = [
  "lundi",
  "mardi",
  "mercredi",
  "jeudi",
  "vendredi",
  "samedi",
  "dimanche",
] as const;
const MONTHS_FR = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
] as const;

const weekdayName = (day: Temporal.PlainDate): string => WEEKDAYS_FR[day.dayOfWeek - 1] ?? "";

/** « Mardi 24 novembre » : le sous-titre d'Aujourd'hui, dans le calendrier du foyer. */
export function formatDayLabel(day: Temporal.PlainDate): string {
  const label = day.toLocaleString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return label.charAt(0).toLocaleUpperCase("fr") + label.slice(1);
}

function dueDayLabel(day: Temporal.PlainDate, today: Temporal.PlainDate): string {
  const offset = daysBetween(today, day);
  if (offset === 0) return "aujourd’hui";
  if (offset === 1) return "demain";
  if (Math.abs(offset) <= 6) return weekdayName(day);
  return `${day.day} ${MONTHS_FR[day.month - 1] ?? ""}`;
}

const timeLabel = (instant: Temporal.Instant, timeZone: string): string => {
  const zoned = instant.toZonedDateTimeISO(timeZone);
  return `${String(zoned.hour).padStart(2, "0")}:${String(zoned.minute).padStart(2, "0")}`;
};

// ── Rythme ────────────────────────────────────────────────────────────────────

const intervalIsValid = (days: number): boolean =>
  Number.isInteger(days) && days >= 1 && days <= MAX_INTERVAL_DAYS;

const weekdayIsValid = (day: number): boolean => Number.isInteger(day) && day >= 1 && day <= 7;

const scheduleHasDays = (schedule: Schedule): boolean =>
  schedule.kind === "weekdays"
    ? schedule.weekdays.length > 0 &&
      schedule.weekdays.length <= 7 &&
      new Set(schedule.weekdays).size === schedule.weekdays.length &&
      schedule.weekdays.every(weekdayIsValid)
    : intervalIsValid(schedule.days);

/** La première occurrence du rythme à partir de `from` (inclus), filtrée par la date d'effet. */
export function plannedDayOnOrAfter(
  task: Pick<Task, "schedule" | "startDate" | "scheduleEffectiveFrom">,
  from: Temporal.PlainDate,
): Temporal.PlainDate | undefined {
  const { schedule } = task;
  if (!schedule || !scheduleHasDays(schedule)) return undefined;
  const effectiveFrom = task.scheduleEffectiveFrom;
  if (schedule.kind === "weekdays") {
    const start = compareDays(from, effectiveFrom) < 0 ? effectiveFrom : from;
    for (let offset = 0; offset < 7; offset += 1) {
      const candidate = start.add({ days: offset });
      if (schedule.weekdays.includes(candidate.dayOfWeek as Weekday)) return candidate;
    }
    return undefined;
  }
  const first = Math.max(0, Math.ceil(daysBetween(task.startDate, effectiveFrom) / schedule.days));
  const index = Math.max(first, Math.ceil(daysBetween(task.startDate, from) / schedule.days));
  return task.startDate.add({ days: index * schedule.days });
}

/** La dernière occurrence du rythme à ou avant `day`, filtrée par la date d'effet. */
export function plannedDayOnOrBefore(
  task: Pick<Task, "schedule" | "startDate" | "scheduleEffectiveFrom">,
  day: Temporal.PlainDate,
): Temporal.PlainDate | undefined {
  const { schedule } = task;
  if (!schedule || !scheduleHasDays(schedule)) return undefined;
  const effectiveFrom = task.scheduleEffectiveFrom;
  if (schedule.kind === "weekdays") {
    for (let offset = 0; offset < 7; offset += 1) {
      const candidate = day.subtract({ days: offset });
      if (compareDays(candidate, effectiveFrom) < 0) return undefined;
      if (schedule.weekdays.includes(candidate.dayOfWeek as Weekday)) return candidate;
    }
    return undefined;
  }
  const first = Math.max(0, Math.ceil(daysBetween(task.startDate, effectiveFrom) / schedule.days));
  const index = Math.floor(daysBetween(task.startDate, day) / schedule.days);
  return index < first ? undefined : task.startDate.add({ days: index * schedule.days });
}

/** Une validation de plus avance d'un jour prévu (rattrapage, puis jour suivant). */
function advanceCoverage(
  task: Pick<Task, "schedule" | "startDate" | "scheduleEffectiveFrom">,
  frontier: Temporal.PlainDate | undefined,
  day: Temporal.PlainDate,
): Temporal.PlainDate | undefined {
  const last = plannedDayOnOrBefore(task, day);
  if (last && (!frontier || compareDays(last, frontier) > 0)) return last;
  const start =
    frontier && compareDays(frontier, day) > 0 ? frontier.add({ days: 1 }) : day.add({ days: 1 });
  return plannedDayOnOrAfter(task, start) ?? frontier;
}

const isDaily = (schedule: Schedule): boolean =>
  schedule.kind === "interval" ? schedule.days === 1 : schedule.weekdays.length === 7;

// ── Règles de forme ────────────────────────────────────────────────────────────

export type TaskRuleFailure =
  | "routine_needs_schedule_or_delay"
  | "routine_rule_on_once"
  | "due_date_on_routine"
  | "schedule_empty"
  | "invalid_weekdays"
  | "invalid_interval"
  | "invalid_max_delay"
  | "step_count_invalid"
  | "steps_on_once"
  | "invalid_step_label"
  | "invalid_step_delay";

function scheduleIssue(schedule: Schedule | undefined): TaskRuleFailure | undefined {
  if (!schedule) return undefined;
  if (schedule.kind === "weekdays") {
    const { weekdays } = schedule;
    if (weekdays.length === 0) return "schedule_empty";
    const unique = new Set(weekdays).size === weekdays.length;
    return unique && weekdays.length <= 7 && weekdays.every(weekdayIsValid)
      ? undefined
      : "invalid_weekdays";
  }
  return intervalIsValid(schedule.days) ? undefined : "invalid_interval";
}

function maxDelayIssue(maxDelay: number | undefined): TaskRuleFailure | undefined {
  if (maxDelay === undefined) return undefined;
  return Number.isInteger(maxDelay) && maxDelay >= 1 && maxDelay <= MAX_DELAY_DAYS
    ? undefined
    : "invalid_max_delay";
}

/** La forme minimale d'une tâche, sans son identité ni son owner (validation partagée). */
export type TaskShape = {
  readonly kind: TaskKind;
  readonly schedule?: Schedule | undefined;
  readonly maxDelayDays?: number | undefined;
  readonly dueDate?: Temporal.PlainDate | undefined;
  readonly steps?: readonly StepShape[] | undefined;
};

/** Ce que la validation d'étapes regarde : un libellé et un délai, sans identité. */
export type StepShape = {
  readonly label: string;
  readonly delayMinutes: number;
};

/** La première règle d'étapes violée, `undefined` si la liste est valide. */
function stepIssue(
  steps: readonly StepShape[] | undefined,
  kind: TaskKind,
): TaskRuleFailure | undefined {
  if (!steps || steps.length === 0) return undefined;
  if (kind === "once") return "steps_on_once";
  if (steps.length < STEP_MIN || steps.length > STEP_MAX) return "step_count_invalid";
  const label = steps.find((step) => {
    const trimmed = step.label.trim();
    return graphemeCount(trimmed) === 0 || graphemeCount(trimmed) > STEP_LABEL_MAX;
  });
  if (label) return "invalid_step_label";
  const delay = steps.find(
    (step) =>
      !Number.isInteger(step.delayMinutes) ||
      step.delayMinutes < 0 ||
      step.delayMinutes > STEP_DELAY_MAX_MINUTES,
  );
  return delay ? "invalid_step_delay" : undefined;
}

/** La première règle de rythme violée pour cette forme, `undefined` si elle est valide. */
export function taskRuleIssue(task: TaskShape): TaskRuleFailure | undefined {
  const steps = stepIssue(task.steps, task.kind);
  if (steps) return steps;
  if (task.kind === "once") {
    return task.schedule || task.maxDelayDays !== undefined ? "routine_rule_on_once" : undefined;
  }
  if (task.dueDate) return "due_date_on_routine";
  if (!task.schedule && task.maxDelayDays === undefined) {
    return "routine_needs_schedule_or_delay";
  }
  return scheduleIssue(task.schedule) ?? maxDelayIssue(task.maxDelayDays);
}

/** La première règle de forme violée, `undefined` si la tâche est valide. */
export function validateTaskRule(task: Task): TaskRuleFailure | undefined {
  return taskRuleIssue(task);
}

export function validateWeights(weights: Weights): "invalid_weight" | undefined {
  return [weights.execution, weights.thinking].every(
    (value) => Number.isInteger(value) && value >= 1 && value <= 3,
  )
    ? undefined
    : "invalid_weight";
}

/** Les champs d'un formulaire de tâche, avant de lui donner son identité et son foyer. */
export type TaskDraft = {
  readonly title: string;
  readonly notes?: string | undefined;
  readonly emoji: string;
  readonly kind: TaskKind;
  readonly schedule?: Schedule | undefined;
  readonly maxDelayDays?: number | undefined;
  readonly dueDate?: Temporal.PlainDate | undefined;
  readonly steps?: readonly StepShape[] | undefined;
  readonly weights: Weights;
};

export type TaskInputFailure =
  | "invalid_title"
  | "invalid_notes"
  | "invalid_emoji"
  | "invalid_weight"
  | TaskRuleFailure;

const graphemeSegments = new Intl.Segmenter("fr", { granularity: "grapheme" });

const graphemeCount = (value: string): number => Array.from(graphemeSegments.segment(value)).length;

/**
 * Une icône de tâche : exactement un graphème qui contient un pictogramme, sans lettre ni chiffre.
 * Refuse le texte libre (« Lessive ») et les emoji collés.
 */
export function isTaskEmoji(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0 || graphemeCount(trimmed) !== 1) return false;
  if (/[\p{L}\p{N}]/u.test(trimmed)) return false;
  return /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(trimmed);
}

/**
 * Les bornes du formulaire, côté domaine : titre rogné (1–80), notes (≤ 500), une icône emoji,
 * poids 1–3 et règle routine/ponctuelle. L'appartenance de l'owner au foyer se vérifie au serveur.
 */
export function validateTaskDraft(draft: TaskDraft): TaskInputFailure | undefined {
  const title = draft.title.trim();
  if (graphemeCount(title) === 0 || graphemeCount(title) > TASK_TITLE_MAX) return "invalid_title";
  const notes = draft.notes?.trim() ?? "";
  if (graphemeCount(notes) > TASK_NOTES_MAX) return "invalid_notes";
  const weight = validateWeights(draft.weights);
  if (weight) return weight;
  if (!isTaskEmoji(draft.emoji)) return "invalid_emoji";
  return taskRuleIssue(draft);
}

// ── État dérivé ──────────────────────────────────────────────────────────────

/** Section d'Aujourd'hui dans laquelle la tâche se range. */
export type TaskSection = "late" | "todo" | "done" | "tomorrow" | "hidden";

export type TaskState = {
  readonly isDue: boolean;
  readonly isOverdue: boolean;
  readonly isTomorrow: boolean;
  readonly isDoneToday: boolean;
  readonly section: TaskSection;
  /** Phrase courte et concrète (« Prévue lundi », « 3 j sans · max 3 j », « Faite à 13:20 »). */
  readonly reason: string;
  /** Prochain jour prévu non couvert (le plus ancien s'il y en a plusieurs). */
  readonly nextOccurrence?: Temporal.PlainDate | undefined;
  /** Jour où le délai max tombe, s'il existe. */
  readonly maxDueDate?: Temporal.PlainDate | undefined;
};

const sectionOf = (
  isDue: boolean,
  isOverdue: boolean,
  isDoneToday: boolean,
  isTomorrow: boolean,
): TaskSection => {
  if (isDue) return isOverdue ? "late" : "todo";
  if (isDoneToday) return "done";
  if (isTomorrow) return "tomorrow";
  return "hidden";
};

const sortCompletions = (completions: readonly Completion[]): readonly Completion[] =>
  completions
    .filter((entry) => entry.cancelledAt === undefined)
    .toSorted(
      (a, b) => Temporal.Instant.compare(a.completedAt, b.completedAt) || a.id.localeCompare(b.id),
    );

const latestActive = (completions: readonly Completion[]): Completion | undefined =>
  sortCompletions(completions).at(-1);

function doneReason(
  doneToday: readonly Completion[],
  timeZone: string,
  names: ReadonlyMap<string, string>,
): string | undefined {
  const entry = sortCompletions(doneToday).at(-1);
  if (!entry) return undefined;
  const time = timeLabel(entry.completedAt, timeZone);
  if (!entry.isHelp) return `Faite à ${time}`;
  const name = names.get(entry.completedByMemberId);
  return name ? `Faite par ${name} à ${time} · coup de main` : `Faite à ${time} · coup de main`;
}

/** Dernier jour prévu couvert en partant d'un seuil initial puis des validations actives. */
function coverage(
  task: Task,
  active: readonly Completion[],
  timeZone: string,
  initial?: Temporal.PlainDate,
): Temporal.PlainDate | undefined {
  let frontier = initial;
  for (const entry of active) {
    const day = localDay(entry.completedAt, timeZone);
    if (compareDays(day, task.scheduleEffectiveFrom) < 0) continue;
    frontier = advanceCoverage(task, frontier, day);
  }
  return frontier;
}

/** Dernier jour prévu couvert par les validations non annulées strictement antérieures à `day`. */
export function coverageBeforeDay(
  task: Task,
  completions: readonly Completion[],
  day: Temporal.PlainDate,
  timeZone: string,
): Temporal.PlainDate | undefined {
  if (task.kind !== "recurring" || !task.schedule) return undefined;
  const prior = sortCompletions(completions).filter((entry) => {
    const entryDay = localDay(entry.completedAt, timeZone);
    return compareDays(entryDay, task.scheduleEffectiveFrom) >= 0 && compareDays(entryDay, day) < 0;
  });
  return coverage(task, prior, timeZone);
}

/** L'état d'une ponctuelle : validée une fois, elle est terminée (hors vues actives). */
function onceState(
  task: Task,
  latest: Completion | undefined,
  doneToday: readonly Completion[],
  today: Temporal.PlainDate,
  names: ReadonlyMap<string, string>,
  timeZone: string,
): TaskState {
  const dueDate = task.dueDate;
  const isDue = dueDate !== undefined && latest === undefined && compareDays(today, dueDate) >= 0;
  const isOverdue = isDue && dueDate !== undefined && compareDays(dueDate, today) < 0;
  const isTomorrow =
    dueDate !== undefined &&
    latest === undefined &&
    compareDays(dueDate, today) > 0 &&
    sameDay(dueDate, today.add({ days: 1 }));
  const isDoneToday = doneToday.length > 0;
  const reason =
    doneReason(doneToday, timeZone, names) ??
    (dueDate ? `Prévue ${dueDayLabel(dueDate, today)}` : "Sans échéance");
  return {
    isDue,
    isOverdue,
    isTomorrow,
    isDoneToday,
    section: sectionOf(isDue, isOverdue, isDoneToday, isTomorrow),
    reason,
  };
}

type RecurringTiming = {
  readonly coveredThrough?: Temporal.PlainDate | undefined;
  readonly nextOccurrence?: Temporal.PlainDate | undefined;
  readonly maxDueDate?: Temporal.PlainDate | undefined;
  readonly dueSince?: Temporal.PlainDate | undefined;
  readonly isDue: boolean;
  readonly isOverdue: boolean;
  readonly isTomorrow: boolean;
};

function maxDelayDueDay(
  task: Task,
  lastDay: Temporal.PlainDate | undefined,
): Temporal.PlainDate | undefined {
  if (task.maxDelayDays === undefined) return undefined;
  if (lastDay) return lastDay.add({ days: task.maxDelayDays });
  return task.schedule ? undefined : task.startDate;
}

function earliestDay(
  days: readonly (Temporal.PlainDate | undefined)[],
): Temporal.PlainDate | undefined {
  return days.reduce<Temporal.PlainDate | undefined>(
    (earliest, entry) =>
      entry !== undefined && (!earliest || compareDays(entry, earliest) < 0) ? entry : earliest,
    undefined,
  );
}

const isTomorrowDay = (day: Temporal.PlainDate | undefined, today: Temporal.PlainDate): boolean =>
  day !== undefined && sameDay(day, today.add({ days: 1 }));

function uncoveredOccurrence(
  task: Task,
  active: readonly Completion[],
  timeZone: string,
  initial?: Temporal.PlainDate,
): {
  readonly coveredThrough: Temporal.PlainDate | undefined;
  readonly nextOccurrence: Temporal.PlainDate | undefined;
} {
  const coveredThrough = coverage(task, active, timeZone, initial);
  return {
    coveredThrough,
    nextOccurrence: plannedDayOnOrAfter(
      task,
      coveredThrough ? coveredThrough.add({ days: 1 }) : task.scheduleEffectiveFrom,
    ),
  };
}

function timingDueDays(
  nextOccurrence: Temporal.PlainDate | undefined,
  maxDueDate: Temporal.PlainDate | undefined,
  today: Temporal.PlainDate,
) {
  const rhythmDue = nextOccurrence !== undefined && compareDays(nextOccurrence, today) <= 0;
  const maxDue = maxDueDate !== undefined && compareDays(maxDueDate, today) <= 0;
  const dueSince = earliestDay([
    rhythmDue ? nextOccurrence : undefined,
    maxDue ? maxDueDate : undefined,
  ]);
  return {
    dueSince,
    isDue: dueSince !== undefined,
    isOverdue: dueSince !== undefined && compareDays(dueSince, today) < 0,
  };
}

function recurringTiming(
  task: Task,
  active: readonly Completion[],
  latest: Completion | undefined,
  today: Temporal.PlainDate,
  timeZone: string,
  initial?: Temporal.PlainDate,
): RecurringTiming {
  const { coveredThrough, nextOccurrence } = uncoveredOccurrence(task, active, timeZone, initial);
  const lastDay = latest ? localDay(latest.completedAt, timeZone) : undefined;
  const maxDueDate = maxDelayDueDay(task, lastDay);
  const due = timingDueDays(nextOccurrence, maxDueDate, today);
  return {
    coveredThrough,
    nextOccurrence,
    maxDueDate,
    dueSince: due.dueSince,
    isDue: due.isDue,
    isOverdue: due.isOverdue,
    isTomorrow:
      !due.isDue && (isTomorrowDay(nextOccurrence, today) || isTomorrowDay(maxDueDate, today)),
  };
}

function maxDelayReason(
  task: Task,
  timing: RecurringTiming,
  latest: Completion | undefined,
  today: Temporal.PlainDate,
  timeZone: string,
): string | undefined {
  if (task.maxDelayDays === undefined || latest === undefined || timing.maxDueDate === undefined) {
    return undefined;
  }
  const dueByMax =
    timing.isDue && timing.dueSince !== undefined && sameDay(timing.dueSince, timing.maxDueDate);
  if (!dueByMax && !(timing.isTomorrow && isTomorrowDay(timing.maxDueDate, today))) {
    return undefined;
  }
  const lastDay = localDay(latest.completedAt, timeZone);
  return `${daysBetween(lastDay, today)} j sans · max ${task.maxDelayDays} j`;
}

const rhythmReferenceDay = (
  task: Task,
  timing: RecurringTiming,
  today: Temporal.PlainDate,
): Temporal.PlainDate | undefined => {
  if (!timing.isDue) return timing.nextOccurrence;
  const ceiling = timing.isOverdue ? today.subtract({ days: 1 }) : today;
  return plannedDayOnOrBefore(task, ceiling) ?? timing.nextOccurrence;
};

function rhythmReason(
  task: Task,
  timing: RecurringTiming,
  today: Temporal.PlainDate,
): string | undefined {
  if (!task.schedule) return undefined;
  const day = rhythmReferenceDay(task, timing, today);
  if (!day) return undefined;
  if (timing.isOverdue) return `Prévue ${dueDayLabel(day, today)}`;
  if (isTomorrowDay(day, today)) return "Prévue demain";
  if (timing.isDue && isDaily(task.schedule)) return "Tous les jours";
  return `Prévue ${dueDayLabel(day, today)}`;
}

function recurringState(
  task: Task,
  active: readonly Completion[],
  latest: Completion | undefined,
  doneToday: readonly Completion[],
  today: Temporal.PlainDate,
  names: ReadonlyMap<string, string>,
  timeZone: string,
  initial?: Temporal.PlainDate,
): TaskState {
  const timing = recurringTiming(task, active, latest, today, timeZone, initial);
  const reason =
    doneReason(doneToday, timeZone, names) ??
    maxDelayReason(task, timing, latest, today, timeZone) ??
    rhythmReason(task, timing, today) ??
    "À faire";
  return {
    isDue: timing.isDue,
    isOverdue: timing.isOverdue,
    isTomorrow: timing.isTomorrow,
    isDoneToday: doneToday.length > 0,
    section: sectionOf(timing.isDue, timing.isOverdue, doneToday.length > 0, timing.isTomorrow),
    reason,
    nextOccurrence: timing.nextOccurrence,
    maxDueDate: timing.maxDueDate,
  };
}

/**
 * L'état d'une tâche déduit de ses validations (annulées comprises), de sa règle et de l'instant
 * courant dans le fuseau du foyer. Rien n'est stocké (ADR 0015).
 */
export function taskState(
  task: Task,
  completions: readonly Completion[],
  now: Temporal.Instant,
  timeZone: string,
  names: ReadonlyMap<string, string>,
): TaskState {
  return taskStateForDay(task, completions, localDay(now, timeZone), timeZone, names);
}

/** L'état d'une tâche pour un jour donné : le client l'applique sans lire d'horloge. */
export function taskStateForDay(
  task: Task,
  completions: readonly Completion[],
  today: Temporal.PlainDate,
  timeZone: string,
  names: ReadonlyMap<string, string>,
): TaskState {
  const active = sortCompletions(completions);
  const latest = active.at(-1);
  const doneToday = active.filter((entry) => sameDay(localDay(entry.completedAt, timeZone), today));
  return task.kind === "once"
    ? onceState(task, latest, doneToday, today, names, timeZone)
    : recurringState(task, active, latest, doneToday, today, names, timeZone);
}

export type TaskCompletionWindow = {
  readonly lastCompletion?: Completion | undefined;
  readonly todayCompletions: readonly Completion[];
  readonly priorCoveredThrough?: Temporal.PlainDate | undefined;
};

/**
 * Reconstruit l'état d'une tâche depuis la fenêtre renvoyée par l'API (`lastCompletion`,
 * validations du jour, `priorCoveredThrough`) à parité exacte avec l'historique complet.
 */
export function taskStateFromWindow(
  task: Task,
  window: TaskCompletionWindow,
  today: Temporal.PlainDate,
  timeZone: string,
  names: ReadonlyMap<string, string>,
): TaskState {
  const doneToday = sortCompletions(window.todayCompletions).filter((entry) =>
    sameDay(localDay(entry.completedAt, timeZone), today),
  );
  const prior =
    window.lastCompletion?.cancelledAt === undefined ? window.lastCompletion : undefined;
  const latest = latestActive([...(prior ? [prior] : []), ...doneToday]);
  return task.kind === "once"
    ? onceState(task, latest, doneToday, today, names, timeZone)
    : recurringState(
        task,
        doneToday,
        latest,
        doneToday,
        today,
        names,
        timeZone,
        window.priorCoveredThrough,
      );
}

/** Une validation n'est annulable que le jour du foyer où elle a été faite (ADR 0015, spec §4.2). */
export function canCancelCompletion(
  completion: Completion,
  now: Temporal.Instant,
  timeZone: string,
): boolean {
  return sameDay(localDay(completion.completedAt, timeZone), localDay(now, timeZone));
}

// ── Routines séquentielles : étapes, cycle et coches (ADR 0015, spec §4.3) ────

const byPosition = (steps: readonly TaskStep[]): readonly TaskStep[] =>
  [...steps].toSorted((a, b) => a.position - b.position || a.id.localeCompare(b.id));

const latestInstant = (checks: readonly StepCheck[]): Temporal.Instant =>
  checks.reduce(
    (max, check) => (Temporal.Instant.compare(check.checkedAt, max) > 0 ? check.checkedAt : max),
    checks[0]?.checkedAt ?? Temporal.Instant.fromEpochMilliseconds(0),
  );

const earliestInstant = (checks: readonly StepCheck[]): Temporal.Instant =>
  checks.reduce(
    (min, check) => (Temporal.Instant.compare(check.checkedAt, min) < 0 ? check.checkedAt : min),
    checks[0]?.checkedAt ?? Temporal.Instant.fromEpochMilliseconds(0),
  );

const activeChecksOf = (checks: readonly StepCheck[]): readonly StepCheck[] =>
  checks.filter((check) => check.uncheckedAt === undefined);

/** Le dernier cycle d'une routine, validé ou non ; `undefined` tant qu'aucune étape n'est cochée. */
export type StepCycle = {
  readonly id: string;
  readonly checks: readonly StepCheck[];
  readonly activeChecks: readonly StepCheck[];
  readonly done: number;
  readonly total: number;
  readonly currentStep?: TaskStep | undefined;
  readonly completed: boolean;
  readonly completion?: Completion | undefined;
  readonly startedAt: Temporal.Instant;
};

/**
 * Le cycle le plus récent : un cycle validé reste lisible (fiche tâche), un nouveau cycle ne
 * commence qu'à la prochaine coche. Les coches d'étapes retirées sont ignorées.
 */
export function stepCycle(
  steps: readonly TaskStep[],
  checks: readonly StepCheck[],
  completions: readonly Completion[],
): StepCycle | undefined {
  const ordered = byPosition(steps);
  if (ordered.length === 0) return undefined;
  const known = new Set(ordered.map((step) => step.id));
  const own = checks.filter((check) => known.has(check.stepId));
  if (own.length === 0) return undefined;
  const cycles = new Map<string, StepCheck[]>();
  for (const check of own) {
    const entries = cycles.get(check.cycleId) ?? [];
    entries.push(check);
    cycles.set(check.cycleId, entries);
  }
  const latest = [...cycles.entries()]
    .toSorted(
      ([idA, a], [idB, b]) =>
        Temporal.Instant.compare(latestInstant(a), latestInstant(b)) || idA.localeCompare(idB),
    )
    .at(-1);
  if (!latest) return undefined;
  const [id, entries] = latest;
  const activeChecks = activeChecksOf(entries);
  const doneIds = new Set(activeChecks.map((check) => check.stepId));
  const completion = completions
    .filter((entry) => entry.cycleId === id && entry.cancelledAt === undefined)
    .toSorted(
      (a, b) => Temporal.Instant.compare(a.completedAt, b.completedAt) || a.id.localeCompare(b.id),
    )
    .at(-1);
  const done = ordered.filter((step) => doneIds.has(step.id)).length;
  return {
    id,
    checks: entries,
    activeChecks,
    done,
    total: ordered.length,
    ...(ordered.find((step) => !doneIds.has(step.id)) === undefined
      ? {}
      : { currentStep: ordered.find((step) => !doneIds.has(step.id)) }),
    completed: completion !== undefined,
    ...(completion === undefined ? {} : { completion }),
    startedAt: earliestInstant(entries),
  };
}

const humanMinutes = (minutes: number): string => {
  const total = Math.max(0, Math.floor(minutes));
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  if (hours < 24) {
    const rest = total % 60;
    return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
  }
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest === 0 ? `${days} j` : `${days} j ${rest} h`;
};

/** Délai d'étape en clair : « dans la foulée », « 30 min », « 2 h », « 1 j ». */
export function describeStepDelay(minutes: number): string {
  return minutes === 0 ? "dans la foulée" : humanMinutes(minutes);
}

/** L'étape en cours, son délai écoulé et la raison lisible affichée dans Aujourd'hui. */
export type StepProgress = {
  readonly total: number;
  readonly done: number;
  readonly cycleId?: string | undefined;
  readonly cycleActive: boolean;
  readonly isComplete: boolean;
  readonly currentStep?: TaskStep | undefined;
  readonly isLate: boolean;
  readonly dueAt?: Temporal.Instant | undefined;
  readonly previousCheckedAt?: Temporal.Instant | undefined;
  readonly reason?: string | undefined;
};

function latestCheckFor(cycle: StepCycle | undefined, stepId: string): StepCheck | undefined {
  return cycle
    ? activeChecksOf(cycle.checks).findLast((check) => check.stepId === stepId)
    : undefined;
}

const dueAtOf = (
  step: TaskStep,
  previousCheck: StepCheck | undefined,
): Temporal.Instant | undefined =>
  previousCheck && step.delayMinutes > 0
    ? previousCheck.checkedAt.add({ minutes: step.delayMinutes })
    : undefined;

function stepReasonOf(
  step: TaskStep,
  previousCheck: StepCheck | undefined,
  dueAt: Temporal.Instant | undefined,
  now: Temporal.Instant,
): string {
  const label = `« ${step.label} »`;
  if (dueAt && Temporal.Instant.compare(now, dueAt) > 0) {
    return `${label} · en retard depuis ${humanMinutes(now.since(dueAt, { largestUnit: "minutes" }).minutes)} ⏰`;
  }
  if (step.position === 1 || step.delayMinutes === 0 || previousCheck === undefined) {
    return `${label} · dans la foulée`;
  }
  return dueAt
    ? `${label} · encore ${humanMinutes(now.until(dueAt, { largestUnit: "minutes" }).minutes)}`
    : `${label} · ${humanMinutes(step.delayMinutes)}`;
}

function emptyProgress(total: number, done: number, cycle: StepCycle | undefined): StepProgress {
  return {
    total,
    done,
    cycleActive: false,
    isComplete: cycle?.completed ?? false,
    isLate: false,
    ...(cycle === undefined ? {} : { cycleId: cycle.id }),
  };
}

function progressFields(
  cycle: StepCycle | undefined,
  dueAt: Temporal.Instant | undefined,
  previousCheck: StepCheck | undefined,
): Pick<StepProgress, "cycleId" | "dueAt" | "previousCheckedAt"> {
  return {
    ...(cycle === undefined ? {} : { cycleId: cycle.id }),
    ...(dueAt === undefined ? {} : { dueAt }),
    ...(previousCheck === undefined ? {} : { previousCheckedAt: previousCheck.checkedAt }),
  };
}

const completedOf = (cycle: StepCycle | undefined): boolean => cycle?.completed ?? false;

const currentStepOf = (
  cycle: StepCycle | undefined,
  ordered: readonly TaskStep[],
): TaskStep | undefined => (cycle === undefined ? ordered[0] : cycle.currentStep);

const cycleIsActive = (cycle: StepCycle | undefined, done: number): boolean =>
  cycle !== undefined && done > 0 && !cycle.completed;

const lateOf = (dueAt: Temporal.Instant | undefined, now: Temporal.Instant): boolean =>
  dueAt !== undefined && Temporal.Instant.compare(now, dueAt) > 0;

export function stepProgress(
  steps: readonly TaskStep[],
  checks: readonly StepCheck[],
  completions: readonly Completion[],
  now: Temporal.Instant,
): StepProgress {
  const ordered = byPosition(steps);
  const cycle = stepCycle(ordered, checks, completions);
  const done = cycle?.done ?? 0;
  const currentStep = currentStepOf(cycle, ordered);
  if (!currentStep) return emptyProgress(ordered.length, done, cycle);
  const previousCheck = latestCheckFor(cycle, ordered[currentStep.position - 2]?.id ?? "");
  const dueAt = dueAtOf(currentStep, previousCheck);
  return {
    total: ordered.length,
    done,
    ...progressFields(cycle, dueAt, previousCheck),
    cycleActive: cycleIsActive(cycle, done),
    isComplete: completedOf(cycle),
    currentStep,
    isLate: lateOf(dueAt, now),
    reason: stepReasonOf(currentStep, previousCheck, dueAt, now),
  };
}

/** La portée « Moi » : pendant un cycle, seul l'owner de l'étape en cours voit la routine. */
export function taskScopeOwner(
  task: Pick<Task, "ownerId">,
  progress: Pick<StepProgress, "cycleActive" | "currentStep">,
): string {
  return progress.cycleActive && progress.currentStep ? progress.currentStep.ownerId : task.ownerId;
}

function withCycleState(base: TaskState, progress: StepProgress): TaskState {
  return {
    ...base,
    isDue: progress.cycleActive ? true : base.isDue,
    isOverdue: base.isOverdue,
    section: base.isOverdue ? "late" : progress.cycleActive ? "todo" : base.section,
    reason: progress.reason ?? base.reason,
  };
}

/** Ajoute le cycle d'étapes à un état déjà dérivé (le serveur et le client l'appliquent pareil). */
function applyStepState(
  task: Task,
  base: TaskState,
  now: Temporal.Instant,
  {
    completions,
    stepChecks,
  }: {
    readonly completions: readonly Completion[];
    readonly stepChecks: readonly StepCheck[];
  },
): TaskState {
  const steps = task.steps ?? [];
  if (steps.length === 0) return base;
  const progress = stepProgress(steps, stepChecks, completions, now);
  if (progress.isComplete) return base;
  return progress.cycleActive || base.section === "todo" || base.section === "late"
    ? withCycleState(base, progress)
    : base;
}

/** L'état d'une tâche enrichi de son cycle d'étapes. */
export function taskStateWithSteps(
  task: Task,
  now: Temporal.Instant,
  timeZone: string,
  names: ReadonlyMap<string, string>,
  {
    completions,
    stepChecks,
  }: {
    readonly completions: readonly Completion[];
    readonly stepChecks: readonly StepCheck[];
  },
): TaskState {
  return applyStepState(task, taskState(task, completions, now, timeZone, names), now, {
    completions,
    stepChecks,
  });
}

export type StepCheckPlan =
  | {
      readonly ok: true;
      readonly cycleId: string;
      readonly added: readonly StepCheck[];
      readonly checks: readonly StepCheck[];
      readonly completions: readonly Completion[];
      readonly completesTask: boolean;
      readonly completion?: Completion | undefined;
    }
  | { readonly ok: false; readonly reason: "step_not_found" };

/**
 * Cocher l'étape `stepId` : crée les coches manquantes de `1` à `k` et, si `k` est la dernière,
 * la validation du cycle. L'identifiant de la coche cible vient du client ; les autres sont
 * déterministes, ce qui rend le rejeu sans effet.
 */
function plannedChecks(
  ordered: readonly TaskStep[],
  target: TaskStep,
  open: StepCycle | undefined,
  input: {
    readonly stepId: string;
    readonly memberId: string;
    readonly at: Temporal.Instant;
    readonly checkId: string;
  },
): {
  readonly cycleId: string;
  readonly checked: Set<string>;
  readonly added: readonly StepCheck[];
} {
  const cycleId = open?.id ?? input.checkId;
  const checked = new Set(open?.activeChecks.map((entry) => entry.stepId) ?? []);
  const added = ordered
    .filter((step) => step.position <= target.position && !checked.has(step.id))
    .map((step) => ({
      id: step.id === target.id ? input.checkId : `${input.checkId}:${step.id}`,
      cycleId,
      stepId: step.id,
      checkedByMemberId: input.memberId,
      checkedAt: input.at,
      isHelp: input.memberId !== step.ownerId,
    }));
  return { cycleId, checked: new Set([...checked, ...added.map((entry) => entry.stepId)]), added };
}

function stepCompletionOf(
  input: {
    readonly checkId: string;
    readonly completionId?: string | undefined;
    readonly memberId: string;
    readonly at: Temporal.Instant;
    readonly taskOwnerId?: string | undefined;
  },
  cycleId: string,
): Completion {
  return {
    id: input.completionId ?? `${input.checkId}:completion`,
    householdId: "",
    taskId: "",
    completedByMemberId: input.memberId,
    completedAt: input.at,
    isHelp: input.taskOwnerId !== undefined && input.memberId !== input.taskOwnerId,
    cycleId,
  };
}

export function checkStep(input: {
  readonly steps: readonly TaskStep[];
  readonly checks: readonly StepCheck[];
  readonly completions: readonly Completion[];
  readonly stepId: string;
  readonly memberId: string;
  readonly at: Temporal.Instant;
  readonly checkId: string;
  readonly timeZone: string;
  readonly today: Temporal.PlainDate;
  readonly taskOwnerId?: string | undefined;
  readonly completionId?: string | undefined;
}): StepCheckPlan {
  const ordered = byPosition(input.steps);
  const target = ordered.find((step) => step.id === input.stepId);
  if (!target) return { ok: false, reason: "step_not_found" };
  const cycle = stepCycle(ordered, input.checks, input.completions);
  const open = cycle && !cycle.completed && cycle.done > 0 ? cycle : undefined;
  const planned = plannedChecks(ordered, target, open, input);
  const completesTask = ordered.every((step) => planned.checked.has(step.id));
  const completion = completesTask ? stepCompletionOf(input, planned.cycleId) : undefined;
  return {
    ok: true,
    cycleId: planned.cycleId,
    added: planned.added,
    checks: [...input.checks, ...planned.added],
    completions: completion ? [...input.completions, completion] : input.completions,
    completesTask,
    ...(completion === undefined ? {} : { completion }),
  };
}

/** Décocher l'étape `k` : marque non cochées `k..n` du dernier cycle (sans toucher aux précédentes). */
export function uncheckStep(
  checks: readonly StepCheck[],
  steps: readonly TaskStep[],
  stepId: string,
  memberId: string,
  at: Temporal.Instant,
): readonly StepCheck[] {
  const ordered = byPosition(steps);
  const target = ordered.find((step) => step.id === stepId);
  const cycle = stepCycle(ordered, checks, []);
  if (!target || !cycle) return checks;
  return checks.map((check) => {
    if (check.cycleId !== cycle.id || check.uncheckedAt !== undefined) return check;
    const step = ordered.find((entry) => entry.id === check.stepId);
    if (!step || step.position < target.position) return check;
    return { ...check, uncheckedAt: at, uncheckedByMemberId: memberId };
  });
}

export type StepUncheckPlan =
  | {
      readonly ok: true;
      readonly checks: readonly StepCheck[];
      readonly cycleId: string;
      readonly cancelsCompletion?: Completion | undefined;
    }
  | { readonly ok: false; readonly reason: "step_not_found" | "completion_not_today" };

/** Décocher en cascade, en refusant d'annuler la validation d'un jour passé (409). */
export function planStepUncheck(input: {
  readonly steps: readonly TaskStep[];
  readonly checks: readonly StepCheck[];
  readonly completions: readonly Completion[];
  readonly stepId: string;
  readonly memberId: string;
  readonly at: Temporal.Instant;
  readonly timeZone: string;
  readonly today: Temporal.PlainDate;
}): StepUncheckPlan {
  const ordered = byPosition(input.steps);
  if (!ordered.some((step) => step.id === input.stepId)) {
    return { ok: false, reason: "step_not_found" };
  }
  const cycle = stepCycle(ordered, input.checks, input.completions);
  const completion = cycle?.completion;
  if (completion && !sameDay(localDay(completion.completedAt, input.timeZone), input.today)) {
    return { ok: false, reason: "completion_not_today" };
  }
  return {
    ok: true,
    cycleId: cycle?.id ?? "",
    checks: uncheckStep(input.checks, ordered, input.stepId, input.memberId, input.at),
    ...(completion === undefined ? {} : { cancelsCompletion: completion }),
  };
}

// ── Onglet Tâches et fiche tâche ─────────────────────────────────────────────

/** Nombre d'entrées d'activité montrées par la fiche tâche (les plus récentes). */
export const TASK_ACTIVITY_LIMIT = 20;

const searchKey = (text: string): string =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr").trim();

/** Recherche instantanée par titre, insensible à la casse et aux accents ; vide = tout. */
export function matchesTaskSearch(title: string, query: string): boolean {
  return searchKey(title).includes(searchKey(query));
}

/** Regroupement « Par statut » de l'onglet Tâches. */
export type TaskStatusGroup = "late" | "todo" | "upToDate";

export function statusGroupOf(state: Pick<TaskState, "isDue" | "isOverdue">): TaskStatusGroup {
  if (!state.isDue) return "upToDate";
  return state.isOverdue ? "late" : "todo";
}

/** Une ponctuelle validée (validation non annulée) est terminée : elle sort des vues actives. */
export function isFinished(task: {
  readonly kind: TaskKind;
  readonly lastCompletion: unknown;
}): boolean {
  return task.kind === "once" && task.lastCompletion !== null && task.lastCompletion !== undefined;
}

const WEEKDAYS_SHORT_FR = ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."] as const;

/** « Dim. 22 nov. », avec l'année quand elle diffère de celle de `today`. */
function shortDayLabel(day: Temporal.PlainDate, today: Temporal.PlainDate): string {
  const label = `${WEEKDAYS_SHORT_FR[day.dayOfWeek - 1] ?? ""} ${day.day} ${MONTHS_FR[day.month - 1] ?? ""}`;
  return day.year === today.year ? label : `${label} ${day.year}`;
}

/** Horodatage d'une entrée d'activité dans le fuseau du foyer : « Hier 08:05 ». */
export function formatActivityTime(
  instant: Temporal.Instant,
  today: Temporal.PlainDate,
  timeZone: string,
): string {
  const day = localDay(instant, timeZone);
  const offset = daysBetween(day, today);
  const prefix = offset === 0 ? "Aujourd’hui" : offset === 1 ? "Hier" : shortDayLabel(day, today);
  return `${prefix} ${timeLabel(instant, timeZone)}`;
}

/** Rythme en clair : « Mer. · Dim. », « Tous les 14 jours », « Tous les jours ». */
export function describeSchedule(schedule: Schedule): string {
  if (isDaily(schedule)) return "Tous les jours";
  if (schedule.kind === "interval") return `Tous les ${schedule.days} jours`;
  return schedule.weekdays
    .toSorted((a, b) => a - b)
    .map((day) => WEEKDAYS_SHORT_FR[day - 1] ?? "")
    .join(" · ");
}

/** Délai max en clair : « 1 jour », « 4 jours ». */
export function describeDelay(days: number): string {
  return `${days} jour${days > 1 ? "s" : ""}`;
}

/** Échéance en clair : « Mar. 24 nov. ». */
export function describeDueDate(day: Temporal.PlainDate, today: Temporal.PlainDate): string {
  return shortDayLabel(day, today);
}

// ── Bannière Aujourd'hui ─────────────────────────────────────────────────────

export type TodaySummary = {
  /** Tâches distinctes validées aujourd'hui. */
  readonly done: number;
  /** Tâches encore dues aujourd'hui (En retard + À faire). */
  readonly remaining: number;
  /** `done + remaining`. */
  readonly total: number;
  readonly late: number;
  readonly tomorrow: number;
};

/** Le résumé d'un filtre : X faites sur X + les tâches restantes dues aujourd'hui. */
export function summarizeToday(states: readonly TaskState[]): TodaySummary {
  let done = 0;
  let late = 0;
  let todo = 0;
  let tomorrow = 0;
  for (const state of states) {
    if (state.isDoneToday) done += 1;
    if (state.section === "late") late += 1;
    if (state.section === "todo") todo += 1;
    if (state.section === "tomorrow") tomorrow += 1;
  }
  return { done, remaining: late + todo, total: done + late + todo, late, tomorrow };
}

// ── Services de création (seed, formulaire à venir) ─────────────────────────

export type NewTask = {
  readonly ownerId: string;
  readonly title: string;
  readonly notes?: string | undefined;
  readonly emoji: string;
  readonly kind: TaskKind;
  readonly schedule?: Schedule | undefined;
  readonly startDate?: Temporal.PlainDate | undefined;
  readonly scheduleEffectiveFrom?: Temporal.PlainDate | undefined;
  readonly maxDelayDays?: number | undefined;
  readonly dueDate?: Temporal.PlainDate | undefined;
  readonly steps?: readonly StepDraft[] | undefined;
  readonly trigger: Trigger;
  readonly weights: Weights;
};

/** Une étape telle que saisie : l'identité et la position sont attribuées par le serveur. */
export type StepDraft = {
  readonly id?: string | undefined;
  readonly label: string;
  readonly ownerId: string;
  readonly delayMinutes?: number | undefined;
};

// ── Contrat JSON (ADR 0015) ───────────────────────────────────────────────────

export type CompletionView = {
  readonly id: string;
  readonly householdId: string;
  readonly taskId: string;
  readonly completedByMemberId: string;
  readonly completedAt: string;
  readonly isHelp: boolean;
  readonly cycleId: string | null;
  readonly cancelledAt: string | null;
  readonly cancelledByMemberId: string | null;
};

export type StepView = {
  readonly id: string;
  readonly position: number;
  readonly label: string;
  readonly ownerId: string;
  readonly delayMinutes: number;
};

export type StepCheckView = {
  readonly id: string;
  readonly cycleId: string;
  readonly stepId: string;
  readonly checkedByMemberId: string;
  readonly checkedAt: string;
  readonly isHelp: boolean;
  readonly uncheckedAt: string | null;
  readonly uncheckedByMemberId: string | null;
};

/** Résumé du dernier cycle, prêt à afficher (anneau `k/n`, étape en cours, retard). */
export type TaskCycleView = {
  readonly id: string;
  readonly done: number;
  readonly total: number;
  readonly currentStepId: string | null;
  readonly isLate: boolean;
  readonly completed: boolean;
};

export type TaskStateView = {
  readonly isDue: boolean;
  readonly isOverdue: boolean;
  readonly isTomorrow: boolean;
  readonly isDoneToday: boolean;
  readonly section: TaskSection;
  readonly reason: string;
  readonly nextOccurrence: string | null;
  readonly maxDueDate: string | null;
};

export type TaskView = {
  readonly id: string;
  readonly householdId: string;
  readonly title: string;
  readonly emoji: string;
  readonly kind: TaskKind;
  readonly ownerId: string;
  readonly trigger: Trigger;
  readonly weights: Weights;
  readonly schedule: Schedule | null;
  readonly startDate: string;
  readonly scheduleEffectiveFrom: string;
  readonly maxDelayDays: number | null;
  readonly dueDate: string | null;
  readonly notes: string | null;
  readonly steps: readonly StepView[];
  /** Coches du dernier cycle, annulées comprises (pour la fiche et l'anneau). */
  readonly stepChecks: readonly StepCheckView[];
  readonly cycle: TaskCycleView | null;
  readonly createdAt: string;
  /** Dernière validation non annulée, quel que soit son âge. */
  readonly lastCompletion: CompletionView | null;
  /** Toutes les validations du jour courant, annulées comprises. */
  readonly todayCompletions: readonly CompletionView[];
  /** Dernier jour prévu couvert avant aujourd'hui (dérivé à la volée, ADR 0015). */
  readonly priorCoveredThrough: string | null;
  readonly state: TaskStateView;
};

export type TaskMemberView = {
  readonly id: string;
  readonly name: string;
  readonly tint: Tint;
  /** Emoji de la grille, `null` quand le membre est affiché par ses initiales. */
  readonly avatar: string | null;
  /** Membre retiré du foyer : son nom reste dans l'historique. */
  readonly removed: boolean;
};

export type TasksPayload = {
  /** Instant courant, pour calculer les délais d'étape sans lire l'horloge du navigateur. */
  readonly now: string;
  /** Jour courant dans le fuseau du foyer (`AAAA-MM-JJ`). */
  readonly today: string;
  /** « Mardi 24 novembre », prêt à afficher. */
  readonly todayLabel: string;
  readonly timeZone: string;
  readonly members: readonly TaskMemberView[];
  readonly tasks: readonly TaskView[];
};

/** Une entrée de l'activité d'une tâche : une validation (coup de main ou non), annulée ou non. */
export type ActivityEntryView = {
  /** Identifiant de la validation. */
  readonly id: string;
  readonly completedAt: string;
  /** Le membre qui a validé, ancien membre compris. */
  readonly completedBy: TaskMemberView;
  readonly isHelp: boolean;
  readonly cancelledAt: string | null;
  readonly cancelledBy: TaskMemberView | null;
  /** Validation non annulée du jour du foyer : la fiche propose « Annuler ». */
  readonly cancellable: boolean;
  /** Entrée d'étape : libellé de l'étape et geste (coche ou décoche). */
  readonly stepLabel?: string | undefined;
  readonly action?: "checked" | "unchecked" | undefined;
};

/** `GET /api/tasks/:id/activity` : les dernières entrées, de la plus récente à la plus ancienne. */
export type TaskActivityPayload = {
  readonly taskId: string;
  readonly today: string;
  readonly timeZone: string;
  readonly entries: readonly ActivityEntryView[];
};

export function completionFromView(view: CompletionView): Completion {
  return {
    id: view.id,
    householdId: view.householdId,
    taskId: view.taskId,
    completedByMemberId: view.completedByMemberId,
    completedAt: Temporal.Instant.from(view.completedAt),
    isHelp: view.isHelp,
    ...(view.cycleId ? { cycleId: view.cycleId } : {}),
    ...(view.cancelledAt ? { cancelledAt: Temporal.Instant.from(view.cancelledAt) } : {}),
    ...(view.cancelledByMemberId ? { cancelledByMemberId: view.cancelledByMemberId } : {}),
  };
}

export function taskFromView(view: TaskView): Task {
  return {
    id: view.id,
    householdId: view.householdId,
    ownerId: view.ownerId,
    title: view.title,
    emoji: view.emoji,
    kind: view.kind,
    ...(view.schedule ? { schedule: view.schedule } : {}),
    startDate: Temporal.PlainDate.from(view.startDate),
    scheduleEffectiveFrom: Temporal.PlainDate.from(view.scheduleEffectiveFrom),
    ...(view.maxDelayDays === null ? {} : { maxDelayDays: view.maxDelayDays }),
    ...(view.dueDate === null ? {} : { dueDate: Temporal.PlainDate.from(view.dueDate) }),
    ...(view.notes === null ? {} : { notes: view.notes }),
    ...(view.steps.length === 0 ? {} : { steps: view.steps }),
    trigger: view.trigger,
    weights: view.weights,
    createdAt: Temporal.Instant.from(view.createdAt),
  };
}

export function stepCheckFromView(view: StepCheckView): StepCheck {
  return {
    id: view.id,
    cycleId: view.cycleId,
    stepId: view.stepId,
    checkedByMemberId: view.checkedByMemberId,
    checkedAt: Temporal.Instant.from(view.checkedAt),
    isHelp: view.isHelp,
    ...(view.uncheckedAt ? { uncheckedAt: Temporal.Instant.from(view.uncheckedAt) } : {}),
    ...(view.uncheckedByMemberId ? { uncheckedByMemberId: view.uncheckedByMemberId } : {}),
  };
}

/**
 * Raccourci client : calcule l'état d'un `TaskView` reçu de `GET /api/tasks`, cycle d'étapes
 * compris (mêmes fonctions pures que le serveur).
 */
export function taskStateFromView(
  view: TaskView,
  today: Temporal.PlainDate,
  timeZone: string,
  names: ReadonlyMap<string, string>,
  now?: Temporal.Instant,
): TaskState {
  const task = taskFromView(view);
  const window = {
    lastCompletion: view.lastCompletion ? completionFromView(view.lastCompletion) : undefined,
    todayCompletions: view.todayCompletions.map(completionFromView),
    priorCoveredThrough:
      view.priorCoveredThrough === null
        ? undefined
        : Temporal.PlainDate.from(view.priorCoveredThrough),
  };
  const at =
    now ??
    today
      .toZonedDateTime({ timeZone, plainTime: Temporal.PlainTime.from({ hour: 12 }) })
      .toInstant();
  return applyStepState(task, taskStateFromWindow(task, window, today, timeZone, names), at, {
    completions: [
      ...(window.lastCompletion ? [window.lastCompletion] : []),
      ...window.todayCompletions,
    ],
    stepChecks: view.stepChecks.map(stepCheckFromView),
  });
}

/** `POST /api/tasks/:id/complete` : identifiant de validation généré par le client. */
export const CompleteInput = z.object({ id: z.uuid() }).strict();
export type CompleteInput = z.infer<typeof CompleteInput>;

// ── Contrat d'écriture (POST /api/tasks, PATCH /api/tasks/:id) ──────────────

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const plainDateInput = z
  .string()
  .regex(ISO_DATE, { message: "invalid_date" })
  .refine(
    (value) => {
      try {
        Temporal.PlainDate.from(value);
        return true;
      } catch {
        return false;
      }
    },
    { message: "invalid_date" },
  );

const weekdaysInput = z
  .array(z.number().int())
  .max(7)
  .refine((days) => new Set(days).size === days.length, { message: "duplicate_weekdays" });

export const ScheduleInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("weekdays"), weekdays: weekdaysInput }).strict(),
  z.object({ kind: z.literal("interval"), days: z.number().int() }).strict(),
]);

export const WeightsInput = z
  .object({ execution: z.number().int(), thinking: z.number().int() })
  .strict();

/** Une étape du formulaire : la position vient de l'ordre du tableau. */
export const StepInput = z
  .object({
    id: z.string().min(1).optional(),
    label: z.string(),
    ownerId: z.string().min(1),
    delayMinutes: z.number().int().optional(),
  })
  .strict();

export type StepInput = z.infer<typeof StepInput>;

/** Corps de `POST /api/tasks` : le serveur applique les défauts (owner = créateur, 2/2, manuel). */
export const NewTaskInput = z
  .object({
    title: z.string(),
    notes: z.string().nullish(),
    emoji: z.string(),
    kind: z.enum(["recurring", "once"]),
    ownerId: z.string().min(1).optional(),
    schedule: ScheduleInput.nullish(),
    startDate: plainDateInput.nullish(),
    maxDelayDays: z.number().int().nullish(),
    dueDate: plainDateInput.nullish(),
    trigger: z.enum(["auto", "manual"]).optional(),
    weights: WeightsInput.optional(),
    steps: z.array(StepInput).optional(),
  })
  .strict();

export type NewTaskInput = z.infer<typeof NewTaskInput>;

/** Corps de `PATCH /api/tasks/:id` : seuls les champs présents changent ; `null` efface. */
export const TaskPatchInput = z
  .object({
    title: z.string().optional(),
    notes: z.string().nullish(),
    emoji: z.string().optional(),
    kind: z.enum(["recurring", "once"]).optional(),
    ownerId: z.string().min(1).optional(),
    schedule: ScheduleInput.nullish(),
    startDate: plainDateInput.nullish(),
    maxDelayDays: z.number().int().nullish(),
    dueDate: plainDateInput.nullish(),
    trigger: z.enum(["auto", "manual"]).optional(),
    weights: WeightsInput.optional(),
    steps: z.array(StepInput).nullish(),
  })
  .strict();

export type TaskPatchInput = z.infer<typeof TaskPatchInput>;
