import { expect, test } from "bun:test";
import {
  array,
  assert,
  boolean,
  constantFrom,
  integer,
  option,
  property,
  record,
  uniqueArray,
} from "fast-check";
import {
  canCancelCompletion,
  coverageBeforeDay,
  formatDayLabel,
  localDay,
  summarizeToday,
  taskState,
  taskStateFromWindow,
  validateTaskRule,
  validateWeights,
  type Completion,
  type Schedule,
  type Task,
  type Weekday,
} from "../index";

const DAY = Temporal.PlainDate.from("2026-01-01");
const NAMES = new Map([
  ["alex", "Alex"],
  ["sam", "Sam"],
]);

const at = (day: Temporal.PlainDate, hour = 12, minute = 0, timeZone = "Europe/Paris") =>
  day
    .toZonedDateTime({ timeZone, plainTime: Temporal.PlainTime.from({ hour, minute }) })
    .toInstant();

function routine(overrides: Partial<Task> = {}): Task {
  return {
    id: "task",
    householdId: "household",
    ownerId: "alex",
    title: "Lessive",
    emoji: "🧺",
    kind: "recurring",
    schedule: { kind: "weekdays", weekdays: [2] },
    startDate: DAY,
    scheduleEffectiveFrom: DAY,
    maxDelayDays: undefined,
    dueDate: undefined,
    trigger: "auto",
    weights: { execution: 2, thinking: 2 },
    createdAt: at(DAY, 8),
    deletedAt: undefined,
    ...overrides,
  };
}

function once(overrides: Partial<Task> = {}): Task {
  return routine({
    kind: "once",
    schedule: undefined,
    dueDate: DAY,
    ...overrides,
  });
}

function completion(
  day: Temporal.PlainDate,
  hour: number,
  overrides: Partial<Completion> = {},
  minute = 0,
): Completion {
  return {
    id: "completion",
    householdId: "household",
    taskId: "task",
    completedByMemberId: "alex",
    completedAt: at(day, hour, minute),
    isHelp: false,
    cancelledAt: undefined,
    cancelledByMemberId: undefined,
    ...overrides,
  };
}

const stateOn = (
  task: Task,
  completions: readonly Completion[],
  day: Temporal.PlainDate,
  timeZone = "Europe/Paris",
) => taskState(task, completions, at(day, 18, 0, timeZone), timeZone, NAMES);

const dayArb = integer({ min: 0, max: 120 }).map((days) => DAY.add({ days }));
const weekdaysArb = uniqueArray(integer({ min: 1, max: 7 }), {
  minLength: 1,
  maxLength: 7,
}).map((days) => days.toSorted((a, b) => a - b) as Weekday[]);

function firstMatching(day: Temporal.PlainDate, weekdays: readonly Weekday[]): Temporal.PlainDate {
  let candidate = day;
  while (!weekdays.includes(candidate.dayOfWeek as Weekday)) candidate = candidate.add({ days: 1 });
  return candidate;
}

test("une routine à jours fixes est due à partir du premier jour prévu, jamais avant", () => {
  assert(
    property(dayArb, weekdaysArb, (start, weekdays) => {
      const task = routine({
        schedule: { kind: "weekdays", weekdays },
        startDate: start,
        scheduleEffectiveFrom: start,
      });
      const first = firstMatching(start, weekdays);
      for (let offset = 0; offset < 7; offset += 1) {
        const day = start.add({ days: offset });
        expect(stateOn(task, [], day).isDue).toBe(Temporal.PlainDate.compare(day, first) >= 0);
      }
    }),
    { numRuns: 80 },
  );
});

test("un rythme « tous les N jours » est ancré sur la date de départ, filtré par la date d'effet", () => {
  assert(
    property(
      dayArb,
      integer({ min: 0, max: 40 }),
      integer({ min: 1, max: 20 }),
      (start, offset, days) => {
        const effectiveFrom = start.add({ days: offset });
        const steps = Math.ceil(offset / days);
        const first = start.add({ days: steps * days });
        const task = routine({
          schedule: { kind: "interval", days },
          startDate: start,
          scheduleEffectiveFrom: effectiveFrom,
        });
        if (Temporal.PlainDate.compare(first, start) > 0) {
          expect(stateOn(task, [], first.subtract({ days: 1 })).isDue).toBe(false);
        }
        expect(stateOn(task, [], first).isDue).toBe(true);
        expect(stateOn(task, [], first).isOverdue).toBe(false);
      },
    ),
    { numRuns: 80 },
  );
});

test("une routine sans rythme mais avec un délai max est due dès sa création", () => {
  assert(
    property(dayArb, integer({ min: 1, max: 365 }), (start, maxDelayDays) => {
      const task = routine({
        schedule: undefined,
        maxDelayDays,
        startDate: start,
        scheduleEffectiveFrom: start,
      });
      expect(stateOn(task, [], start).isDue).toBe(true);
      expect(stateOn(task, [], start).isOverdue).toBe(false);
      expect(stateOn(task, [], start.add({ days: 1 })).isOverdue).toBe(true);
    }),
    { numRuns: 50 },
  );
});

test("une validation anticipée couvre le prochain jour prévu", () => {
  assert(
    property(dayArb, integer({ min: 2, max: 10 }), (start, days) => {
      const task = routine({
        schedule: { kind: "interval", days },
        startDate: start,
        scheduleEffectiveFrom: start,
      });
      const first = start;
      const next = start.add({ days });
      const completions = [
        completion(first, 9, { id: "first" }),
        completion(next.subtract({ days: 1 }), 9, { id: "early" }),
      ];
      expect(stateOn(task, completions, next).isDue).toBe(false);
      expect(stateOn(task, completions, next).isOverdue).toBe(false);
      expect(stateOn(task, completions, next.add({ days })).isDue).toBe(true);
    }),
    { numRuns: 80 },
  );
});

test("un jour prévu manqué rend la routine en retard jusqu'à sa validation, et une validation couvre le retard", () => {
  const monday = Temporal.PlainDate.from("2026-11-23");
  const tuesday = monday.add({ days: 1 });
  const task = routine({
    schedule: { kind: "weekdays", weekdays: [1] },
    startDate: monday.subtract({ days: 14 }),
    scheduleEffectiveFrom: monday.subtract({ days: 14 }),
  });

  const late = stateOn(task, [], tuesday);
  expect(late.isOverdue).toBe(true);
  expect(late.section).toBe("late");

  const done = stateOn(task, [completion(tuesday, 10)], tuesday);
  expect(done.isDue).toBe(false);
  expect(done.isDoneToday).toBe(true);
  expect(done.section).toBe("done");
});

test("le délai max rend la routine due N jours après la dernière validation", () => {
  assert(
    property(dayArb, integer({ min: 1, max: 30 }), (doneDay, maxDelayDays) => {
      const start = doneDay.subtract({ days: 30 });
      const task = routine({
        schedule: undefined,
        maxDelayDays,
        startDate: start,
        scheduleEffectiveFrom: start,
      });
      const completions = [completion(doneDay, 9)];
      expect(stateOn(task, completions, doneDay.add({ days: maxDelayDays - 1 })).isDue).toBe(false);
      const due = stateOn(task, completions, doneDay.add({ days: maxDelayDays }));
      expect(due.isDue).toBe(true);
      expect(due.reason).toBe(`${maxDelayDays} j sans · max ${maxDelayDays} j`);
    }),
    { numRuns: 60 },
  );
});

test("les jours suivent le fuseau du foyer, pas celui du serveur", () => {
  const instant = Temporal.Instant.from("2026-11-24T23:30:00Z");
  expect(localDay(instant, "Europe/Paris").toString()).toBe("2026-11-25");
  expect(localDay(instant, "America/New_York").toString()).toBe("2026-11-24");

  const task = once({ dueDate: Temporal.PlainDate.from("2026-11-25") });
  const paris = taskState(task, [], instant, "Europe/Paris", NAMES);
  const newYork = taskState(task, [], instant, "America/New_York", NAMES);
  expect(paris.section).toBe("todo");
  expect(newYork.section).toBe("tomorrow");
});

test("annuler une validation restaure exactement l'état d'avant, y compris après une validation le même jour", () => {
  assert(
    property(
      dayArb,
      integer({ min: 1, max: 14 }),
      integer({ min: 0, max: 3 }),
      (start, days, previousCount) => {
        const today = start.add({ days: 20 });
        const task = routine({
          schedule: { kind: "interval", days },
          startDate: start,
          scheduleEffectiveFrom: start,
        });
        const previous = Array.from({ length: previousCount }, (_, index) =>
          completion(today, 8 + index, { id: `before-${index}` }),
        );
        const before = stateOn(task, previous, today);
        const added = completion(today, 12, { id: "added" });
        const afterAdd = stateOn(task, [...previous, added], today);
        const cancelled = { ...added, cancelledAt: at(today, 18), cancelledByMemberId: "alex" };
        const afterCancel = stateOn(task, [...previous, cancelled], today);

        expect(afterCancel).toEqual(before);
        expect(afterAdd.isDoneToday).toBe(true);
      },
    ),
    { numRuns: 80 },
  );
});

test("on n'annule que les validations du jour courant, dans le fuseau du foyer", () => {
  const today = Temporal.PlainDate.from("2026-11-24");
  const now = at(today, 18);
  expect(canCancelCompletion(completion(today, 9), now, "Europe/Paris")).toBe(true);
  expect(canCancelCompletion(completion(today.subtract({ days: 1 }), 9), now, "Europe/Paris")).toBe(
    false,
  );
  expect(canCancelCompletion(completion(today.add({ days: 1 }), 9), now, "Europe/Paris")).toBe(
    false,
  );
  expect(
    canCancelCompletion(
      completion(today, 9, { cancelledAt: at(today, 10), cancelledByMemberId: "alex" }),
      now,
      "Europe/Paris",
    ),
  ).toBe(true);
  expect(
    canCancelCompletion(
      completion(today.subtract({ days: 1 }), 9, {
        cancelledAt: at(today.subtract({ days: 1 }), 10),
        cancelledByMemberId: "alex",
      }),
      now,
      "Europe/Paris",
    ),
  ).toBe(false);
});

test("le résumé dénombre les tâches distinctes validées aujourd'hui et les restantes dues", () => {
  const today = Temporal.PlainDate.from("2026-11-24");
  const doneTask = once({
    id: "done",
    dueDate: today,
  });
  const done = taskState(
    doneTask,
    [
      completion(today, 9, { taskId: "done" }),
      completion(today, 10, { id: "second", taskId: "done" }),
    ],
    at(today, 18),
    "Europe/Paris",
    NAMES,
  );
  const todo = taskState(
    once({ id: "todo", dueDate: today }),
    [],
    at(today, 18),
    "Europe/Paris",
    NAMES,
  );
  const late = taskState(
    once({ id: "late", dueDate: today.subtract({ days: 1 }) }),
    [],
    at(today, 18),
    "Europe/Paris",
    NAMES,
  );
  const tomorrow = taskState(
    once({ id: "tomorrow", dueDate: today.add({ days: 1 }) }),
    [],
    at(today, 18),
    "Europe/Paris",
    NAMES,
  );
  const hidden = taskState(
    once({ id: "hidden", dueDate: today.add({ days: 3 }) }),
    [],
    at(today, 18),
    "Europe/Paris",
    NAMES,
  );

  expect(summarizeToday([done, todo, late, tomorrow, hidden])).toEqual({
    done: 1,
    remaining: 2,
    total: 3,
    late: 1,
    tomorrow: 1,
  });
});

test("les raisons sont lisibles : retard, échéance, validation simple ou coup de main", () => {
  const today = Temporal.PlainDate.from("2026-11-24");
  const maxTask = routine({
    schedule: undefined,
    maxDelayDays: 3,
    startDate: today.subtract({ days: 10 }),
    scheduleEffectiveFrom: today.subtract({ days: 10 }),
  });
  expect(stateOn(maxTask, [completion(today.subtract({ days: 3 }), 9)], today).reason).toBe(
    "3 j sans · max 3 j",
  );

  const mondayTask = routine({
    schedule: { kind: "weekdays", weekdays: [1] },
    startDate: today.subtract({ days: 14 }),
    scheduleEffectiveFrom: today.subtract({ days: 14 }),
  });
  expect(stateOn(mondayTask, [], today).reason).toBe("Prévue lundi");

  const tomorrowTask = once({ dueDate: today.add({ days: 1 }) });
  expect(stateOn(tomorrowTask, [], today).reason).toBe("Prévue demain");

  const own = taskState(
    once({ dueDate: today }),
    [completion(today, 13, { id: "lunch" }, 20)],
    at(today, 18),
    "Europe/Paris",
    NAMES,
  );
  expect(own.reason).toBe("Faite à 13:20");

  const help = taskState(
    once({ dueDate: today }),
    [
      completion(
        today,
        15,
        {
          id: "help",
          completedByMemberId: "sam",
          isHelp: true,
        },
        10,
      ),
    ],
    at(today, 18),
    "Europe/Paris",
    NAMES,
  );
  expect(help.reason).toBe("Faite par Sam à 15:10 · coup de main");

  expect(formatDayLabel(Temporal.PlainDate.from("2026-11-24"))).toBe("Mardi 24 novembre");
});

test("une ponctuelle sans échéance n'est jamais due ni en retard", () => {
  assert(
    property(dayArb, (today) => {
      const task = once({ dueDate: undefined });
      const state = stateOn(task, [], today);
      expect(state.isDue).toBe(false);
      expect(state.isOverdue).toBe(false);
      expect(state.section).toBe("hidden");
    }),
    { numRuns: 30 },
  );
});

test("la règle minimale d'une routine et les bornes des champs sont vérifiées", () => {
  const base = routine();
  expect(validateTaskRule({ ...base, schedule: undefined, maxDelayDays: undefined })).toBe(
    "routine_needs_schedule_or_delay",
  );
  expect(validateTaskRule({ ...base, maxDelayDays: 3 })).toBeUndefined();
  expect(validateTaskRule({ ...base, schedule: undefined, maxDelayDays: 3 })).toBeUndefined();
  expect(validateTaskRule({ ...base, schedule: { kind: "weekdays", weekdays: [] } })).toBe(
    "schedule_empty",
  );
  expect(
    validateTaskRule({ ...base, schedule: { kind: "weekdays", weekdays: [0 as Weekday] } }),
  ).toBe("invalid_weekdays");
  expect(
    validateTaskRule({ ...base, schedule: { kind: "weekdays", weekdays: [8 as Weekday] } }),
  ).toBe("invalid_weekdays");
  expect(validateTaskRule({ ...base, schedule: { kind: "interval", days: 0 } })).toBe(
    "invalid_interval",
  );
  expect(validateTaskRule({ ...base, schedule: { kind: "interval", days: 366 } })).toBe(
    "invalid_interval",
  );
  expect(validateTaskRule({ ...base, schedule: undefined, maxDelayDays: 0 })).toBe(
    "invalid_max_delay",
  );
  expect(validateTaskRule({ ...base, schedule: undefined, maxDelayDays: 366 })).toBe(
    "invalid_max_delay",
  );
  expect(validateTaskRule({ ...base, dueDate: DAY })).toBe("due_date_on_routine");
  expect(validateTaskRule(once({ schedule: { kind: "interval", days: 3 } }))).toBe(
    "routine_rule_on_once",
  );
  expect(validateWeights({ execution: 0 as 1, thinking: 2 })).toBe("invalid_weight");
  expect(validateWeights({ execution: 4 as 1, thinking: 2 })).toBe("invalid_weight");
  expect(validateWeights({ execution: 1, thinking: 3 })).toBeUndefined();
});

test("les jours de semaine fixes ne dépendent que du calendrier, pas du fuseau de l'appareil", () => {
  const task = routine({
    schedule: { kind: "weekdays", weekdays: [2] },
    startDate: Temporal.PlainDate.from("2026-11-01"),
    scheduleEffectiveFrom: Temporal.PlainDate.from("2026-11-01"),
  });
  const tuesday = Temporal.PlainDate.from("2026-11-24");
  const previousTuesday = [completion(Temporal.PlainDate.from("2026-11-17"), 9)];
  expect(stateOn(task, previousTuesday, tuesday).isDue).toBe(true);
  expect(stateOn(task, previousTuesday, tuesday.subtract({ days: 1 })).isDue).toBe(false);
});

test("un rythme de jours fixes vide ne produit aucun jour prévu", () => {
  const task = routine({
    schedule: { kind: "weekdays", weekdays: [] } as unknown as Schedule,
    startDate: DAY,
    scheduleEffectiveFrom: DAY,
  });
  const state = stateOn(task, [], DAY.add({ days: 3 }));
  expect(state.isDue).toBe(false);
});

test("quelle que soit la liste, la bannière vaut X faites sur X + les restantes dues", () => {
  const outcome = record({
    done: boolean(),
    section: constantFrom(
      "late" as const,
      "todo" as const,
      "done" as const,
      "tomorrow" as const,
      "hidden" as const,
    ),
  });
  assert(
    property(array(outcome, { maxLength: 20 }), (outcomes) => {
      const states = outcomes.map(({ done, section }) => ({
        isDue: section === "late" || section === "todo",
        isOverdue: section === "late",
        isTomorrow: section === "tomorrow",
        isDoneToday: done,
        section,
        reason: "",
      }));
      const done = states.filter((state) => state.isDoneToday).length;
      const late = states.filter((state) => state.section === "late").length;
      const todo = states.filter((state) => state.section === "todo").length;
      const tomorrow = states.filter((state) => state.section === "tomorrow").length;

      expect(summarizeToday(states)).toEqual({
        done,
        remaining: late + todo,
        total: done + late + todo,
        late,
        tomorrow,
      });
    }),
    { numRuns: 100 },
  );
});

test("une validation anticipée faite la veille couvre toujours le jour prévu, même via la fenêtre API", () => {
  const effectiveFrom = Temporal.PlainDate.from("2026-11-01");
  const task = routine({
    schedule: { kind: "weekdays", weekdays: [3] },
    startDate: effectiveFrom,
    scheduleEffectiveFrom: effectiveFrom,
  });
  const wednesdayPrev = Temporal.PlainDate.from("2026-11-18");
  const tuesdayEarly = Temporal.PlainDate.from("2026-11-24");
  const wednesday = Temporal.PlainDate.from("2026-11-25");
  const all = [
    completion(wednesdayPrev, 10, { id: "c1" }),
    completion(tuesdayEarly, 18, { id: "c2" }),
  ];

  const full = taskState(task, all, at(wednesday, 18), "Europe/Paris", NAMES);
  const windowed = taskStateFromWindow(
    task,
    {
      lastCompletion: all[1],
      todayCompletions: [],
      priorCoveredThrough: coverageBeforeDay(task, all, wednesday, "Europe/Paris"),
    },
    wednesday,
    "Europe/Paris",
    NAMES,
  );

  expect(full.isDue).toBe(false);
  expect(full.section).toBe("hidden");
  expect(windowed).toEqual(full);
});

test("une routine en retard qui tombe aussi aujourd'hui affiche le jour manqué, jamais « Prévue aujourd’hui »", () => {
  const start = Temporal.PlainDate.from("2026-11-01");
  const tuesday = Temporal.PlainDate.from("2026-11-24");
  const prevTuesday = Temporal.PlainDate.from("2026-11-17");

  const monTue = routine({
    schedule: { kind: "weekdays", weekdays: [1, 2] },
    startDate: start,
    scheduleEffectiveFrom: start,
  });
  const monTueState = stateOn(monTue, [completion(prevTuesday, 9)], tuesday);
  expect(monTueState.section).toBe("late");
  expect(monTueState.reason).toBe("Prévue lundi");

  const daily = routine({
    schedule: { kind: "weekdays", weekdays: [1, 2, 3, 4, 5, 6, 7] },
    startDate: start,
    scheduleEffectiveFrom: start,
  });
  const dailyState = stateOn(
    daily,
    [completion(Temporal.PlainDate.from("2026-11-22"), 9)],
    tuesday,
  );
  expect(dailyState.section).toBe("late");
  expect(dailyState.reason).toBe("Prévue lundi");
});

const taskConfigArb = record({
  kind: constantFrom("weekdays" as const, "interval" as const, "delay" as const, "once" as const),
  startOffset: integer({ min: 0, max: 30 }),
  effectiveOffset: integer({ min: 0, max: 10 }),
  todayOffset: integer({ min: 0, max: 50 }),
  weekdays: weekdaysArb,
  intervalDays: integer({ min: 1, max: 14 }),
  maxDelayDays: option(integer({ min: 1, max: 14 }), { nil: undefined }),
  dueDelta: option(integer({ min: -5, max: 5 }), { nil: undefined }),
  timeZone: constantFrom("Europe/Paris", "America/New_York", "UTC"),
});

function buildRandomTask(config: {
  readonly kind: "weekdays" | "interval" | "delay" | "once";
  readonly startOffset: number;
  readonly effectiveOffset: number;
  readonly todayOffset: number;
  readonly weekdays: readonly Weekday[];
  readonly intervalDays: number;
  readonly maxDelayDays: number | undefined;
  readonly dueDelta: number | undefined;
}) {
  const startDate = DAY.add({ days: config.startOffset });
  const today = DAY.add({ days: config.todayOffset });
  const base = {
    startDate,
    scheduleEffectiveFrom: startDate.add({ days: config.effectiveOffset }),
  };
  if (config.kind === "once") {
    return {
      today,
      task: once({
        ...base,
        dueDate: config.dueDelta === undefined ? undefined : today.add({ days: config.dueDelta }),
      }),
    };
  }
  const schedule: Schedule | undefined =
    config.kind === "weekdays"
      ? { kind: "weekdays", weekdays: config.weekdays }
      : config.kind === "interval"
        ? { kind: "interval", days: config.intervalDays }
        : undefined;
  return {
    today,
    task: routine({
      ...base,
      schedule,
      maxDelayDays: config.kind === "delay" ? (config.maxDelayDays ?? 3) : config.maxDelayDays,
    }),
  };
}

test("la fenêtre dérivée (lastCompletion + todayCompletions + priorCoveredThrough) donne exactement le même état que l'historique complet", () => {
  const entryArb = record({
    dayRatio: integer({ min: 0, max: 50 }),
    hour: integer({ min: 0, max: 23 }),
    minute: integer({ min: 0, max: 59 }),
    cancelled: boolean(),
    isHelp: boolean(),
  });
  assert(
    property(taskConfigArb, array(entryArb, { maxLength: 15 }), (config, entries) => {
      const { task, today } = buildRandomTask(config);
      const completions = entries.map((entry, index) => {
        const day = DAY.add({ days: Math.min(entry.dayRatio, config.todayOffset) });
        const instant = at(day, entry.hour, entry.minute, config.timeZone);
        return completion(day, entry.hour, {
          id: `c-${index}`,
          completedAt: instant,
          completedByMemberId: entry.isHelp ? "sam" : "alex",
          isHelp: entry.isHelp,
          ...(entry.cancelled ? { cancelledAt: instant, cancelledByMemberId: "alex" } : {}),
        });
      });
      const active = completions
        .filter((item) => item.cancelledAt === undefined)
        .toSorted(
          (a, b) =>
            Temporal.Instant.compare(a.completedAt, b.completedAt) || a.id.localeCompare(b.id),
        );
      const todayCompletions = completions.filter((item) =>
        localDay(item.completedAt, config.timeZone).equals(today),
      );
      const now = at(today, 23, 59, config.timeZone);
      const full = taskState(task, completions, now, config.timeZone, NAMES);
      const windowed = taskStateFromWindow(
        task,
        {
          lastCompletion: active.at(-1),
          todayCompletions,
          priorCoveredThrough: coverageBeforeDay(task, completions, today, config.timeZone),
        },
        today,
        config.timeZone,
        NAMES,
      );
      expect(windowed).toEqual(full);
    }),
    { numRuns: 150 },
  );
});

test("les validations antérieures à scheduleEffectiveFrom ne consomment pas les occurrences futures", () => {
  const effectiveFrom = Temporal.PlainDate.from("2026-11-24");
  const octCompletions = ["2026-10-06", "2026-10-13", "2026-10-20"].map((value, index) =>
    completion(Temporal.PlainDate.from(value), 10, { id: `oct-${index}` }),
  );
  const weekly = routine({
    schedule: { kind: "weekdays", weekdays: [2] },
    startDate: Temporal.PlainDate.from("2026-10-01"),
    scheduleEffectiveFrom: effectiveFrom,
  });

  const before = stateOn(weekly, octCompletions, effectiveFrom);
  expect(before.isDue).toBe(true);
  expect(before.isOverdue).toBe(false);
  expect(before.section).toBe("todo");
  expect(before.nextOccurrence?.toString()).toBe("2026-11-24");

  const prior = coverageBeforeDay(weekly, octCompletions, effectiveFrom, "Europe/Paris");
  expect(prior).toBeUndefined();
  expect(
    taskStateFromWindow(
      weekly,
      { lastCompletion: octCompletions.at(-1), todayCompletions: [], priorCoveredThrough: prior },
      effectiveFrom,
      "Europe/Paris",
      NAMES,
    ),
  ).toEqual(before);

  const onDay = completion(effectiveFrom, 14, { id: "on-day" });
  const after = stateOn(weekly, [...octCompletions, onDay], effectiveFrom);
  expect(after.isDue).toBe(false);
  expect(after.section).toBe("done");
  expect(after.nextOccurrence?.toString()).toBe("2026-12-01");

  const interval = routine({
    schedule: { kind: "interval", days: 7 },
    startDate: Temporal.PlainDate.from("2026-10-06"),
    scheduleEffectiveFrom: effectiveFrom,
  });
  const intervalState = stateOn(interval, octCompletions, effectiveFrom);
  expect(intervalState.isDue).toBe(true);
  expect(intervalState.isOverdue).toBe(false);
  expect(intervalState.nextOccurrence?.toString()).toBe("2026-11-24");
});
