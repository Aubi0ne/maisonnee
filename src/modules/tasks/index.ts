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
  | "invalid_max_delay";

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
};

/** La première règle de rythme violée pour cette forme, `undefined` si elle est valide. */
export function taskRuleIssue(task: TaskShape): TaskRuleFailure | undefined {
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
  readonly trigger: Trigger;
  readonly weights: Weights;
};

// ── Contrat JSON (ADR 0015) ───────────────────────────────────────────────────

export type CompletionView = {
  readonly id: string;
  readonly householdId: string;
  readonly taskId: string;
  readonly completedByMemberId: string;
  readonly completedAt: string;
  readonly isHelp: boolean;
  readonly cancelledAt: string | null;
  readonly cancelledByMemberId: string | null;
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
    trigger: view.trigger,
    weights: view.weights,
    createdAt: Temporal.Instant.from(view.createdAt),
  };
}

/** Raccourci client : calcule l'état d'un `TaskView` reçu de `GET /api/tasks`. */
export function taskStateFromView(
  view: TaskView,
  today: Temporal.PlainDate,
  timeZone: string,
  names: ReadonlyMap<string, string>,
): TaskState {
  return taskStateFromWindow(
    taskFromView(view),
    {
      lastCompletion: view.lastCompletion ? completionFromView(view.lastCompletion) : undefined,
      todayCompletions: view.todayCompletions.map(completionFromView),
      priorCoveredThrough:
        view.priorCoveredThrough === null
          ? undefined
          : Temporal.PlainDate.from(view.priorCoveredThrough),
    },
    today,
    timeZone,
    names,
  );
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
  })
  .strict();

export type TaskPatchInput = z.infer<typeof TaskPatchInput>;
