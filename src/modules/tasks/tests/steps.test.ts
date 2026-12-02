import { expect, test } from "bun:test";
import { assert, integer, property } from "fast-check";
import {
  checkStep,
  localDay,
  planStepUncheck,
  STEP_DELAY_MAX_MINUTES,
  stepCycle,
  stepProgress,
  taskScopeOwner,
  taskStateWithSteps,
  uncheckStep,
  validateTaskDraft,
  type Completion,
  type StepCheck,
  type Task,
  type TaskStep,
} from "../index";

const DAY = Temporal.PlainDate.from("2026-11-24");
const ZONE = "Europe/Paris";
const NAMES = new Map([
  ["alex", "Alex"],
  ["sam", "Sam"],
]);

const at = (hour = 18, minute = 0) =>
  DAY.toZonedDateTime({
    timeZone: ZONE,
    plainTime: Temporal.PlainTime.from({ hour, minute }),
  }).toInstant();

function stepsOf(labels: readonly string[], owners?: readonly string[]): readonly TaskStep[] {
  return labels.map((label, index) => ({
    id: `step-${index + 1}`,
    position: index + 1,
    label,
    ownerId: owners?.[index] ?? "alex",
    delayMinutes: index === 0 ? 0 : 60,
  }));
}

function routine(overrides: Partial<Task> = {}): Task {
  return {
    id: "task",
    householdId: "household",
    ownerId: "alex",
    title: "Lessive",
    emoji: "🧺",
    kind: "recurring",
    schedule: { kind: "weekdays", weekdays: [2, 5] },
    startDate: DAY,
    scheduleEffectiveFrom: DAY,
    trigger: "auto",
    weights: { execution: 2, thinking: 2 },
    createdAt: at(8),
    ...overrides,
  };
}

function check(
  stepId: string,
  cycleId: string,
  hour: number,
  overrides: Partial<StepCheck> = {},
): StepCheck {
  return {
    id: `${cycleId}-${stepId}`,
    cycleId,
    stepId,
    checkedByMemberId: "alex",
    checkedAt: at(hour),
    isHelp: false,
    ...overrides,
  };
}

function completion(cycleId: string, hour = 18): Completion {
  return {
    id: "completion",
    householdId: "household",
    taskId: "task",
    completedByMemberId: "alex",
    completedAt: at(hour),
    isHelp: false,
    cycleId,
  };
}

const labels = ["Corbeille → machine", "Étendre", "Ranger"];

function replaceStep(
  steps: readonly TaskStep[],
  index: number,
  patch: Partial<TaskStep>,
): readonly TaskStep[] {
  const next = [...steps];
  const current = next[index];
  if (current) next[index] = { ...current, ...patch };
  return next;
}

function stepAt(steps: readonly TaskStep[], index: number): TaskStep {
  const step = steps[index];
  if (!step) throw new Error(`Étape absente à l'index ${index}`);
  return step;
}

test("une routine accepte 0 étape ou 2 à 10 étapes, jamais une seule ni sur une ponctuelle", () => {
  const base = {
    title: "Lessive",
    emoji: "🧺",
    kind: "recurring" as const,
    schedule: { kind: "weekdays" as const, weekdays: [2] as const },
    weights: { execution: 2 as const, thinking: 2 as const },
  };
  const one = stepsOf(labels.slice(0, 1));
  expect(validateTaskDraft({ ...base, steps: one })).toBe("step_count_invalid");
  expect(validateTaskDraft({ ...base, steps: stepsOf(labels) })).toBeUndefined();
  expect(validateTaskDraft({ ...base, steps: [] })).toBeUndefined();
  expect(
    validateTaskDraft({
      ...base,
      steps: stepsOf(Array.from({ length: 11 }, (_, i) => `Étape ${i}`)),
    }),
  ).toBe("step_count_invalid");
  expect(
    validateTaskDraft({ ...base, kind: "once", schedule: undefined, steps: stepsOf(labels) }),
  ).toBe("steps_on_once");
});

test("un libellé d'étape reste entre 1 et 80 caractères et un délai entre 0 et 7 jours", () => {
  const base = {
    title: "Lessive",
    emoji: "🧺",
    kind: "recurring" as const,
    schedule: { kind: "weekdays" as const, weekdays: [2] as const },
    weights: { execution: 2 as const, thinking: 2 as const },
  };
  const valid = stepsOf(labels);
  expect(validateTaskDraft({ ...base, steps: valid })).toBeUndefined();
  expect(
    validateTaskDraft({
      ...base,
      steps: replaceStep(valid, 1, { label: "   " }),
    }),
  ).toBe("invalid_step_label");
  expect(
    validateTaskDraft({
      ...base,
      steps: replaceStep(valid, 1, { label: "a".repeat(81) }),
    }),
  ).toBe("invalid_step_label");
  expect(
    validateTaskDraft({
      ...base,
      steps: replaceStep(valid, 1, { delayMinutes: STEP_DELAY_MAX_MINUTES + 1 }),
    }),
  ).toBe("invalid_step_delay");
  expect(
    validateTaskDraft({
      ...base,
      steps: replaceStep(valid, 1, { delayMinutes: -1 }),
    }),
  ).toBe("invalid_step_delay");
});

test("cocher l'étape k coche en cascade les précédentes non cochées", () => {
  assert(
    property(integer({ min: 2, max: 10 }), integer({ min: 1, max: 10 }), (count, rawTarget) => {
      const target = Math.min(rawTarget, count);
      const steps = stepsOf(Array.from({ length: count }, (_, i) => `Étape ${i + 1}`));
      const plan = checkStep({
        steps,
        checks: [],
        completions: [],
        stepId: stepAt(steps, target - 1).id,
        memberId: "alex",
        at: at(12),
        checkId: "check",
        timeZone: ZONE,
        today: DAY,
      });
      expect(plan.ok).toBe(true);
      if (!plan.ok) return;
      expect(plan.cycleId).toBe("check");
      expect(plan.added.map((entry) => entry.stepId)).toEqual(
        steps.slice(0, target).map((step) => step.id),
      );
      expect(plan.added.every((entry) => entry.cycleId === "check")).toBe(true);
      expect(plan.completesTask).toBe(target === count);
    }),
    { numRuns: 60 },
  );
});

test("décocher l'étape k décoche k..n et laisse les précédentes cochées", () => {
  assert(
    property(
      integer({ min: 2, max: 10 }),
      integer({ min: 1, max: 10 }),
      integer({ min: 1, max: 10 }),
      (count, rawChecked, rawTarget) => {
        const checked = Math.min(rawChecked, count);
        const target = Math.min(rawTarget, checked);
        const steps = stepsOf(Array.from({ length: count }, (_, i) => `Étape ${i + 1}`));
        const checkedPlan = checkStep({
          steps,
          checks: [],
          completions: [],
          stepId: stepAt(steps, checked - 1).id,
          memberId: "alex",
          at: at(12),
          checkId: "check",
          timeZone: ZONE,
          today: DAY,
        });
        if (!checkedPlan.ok) throw new Error("coche impossible");
        const uncheckPlan = planStepUncheck({
          steps,
          checks: checkedPlan.checks,
          completions: checkedPlan.completions,
          stepId: stepAt(steps, target - 1).id,
          memberId: "alex",
          at: at(13),
          timeZone: ZONE,
          today: DAY,
        });
        expect(uncheckPlan.ok).toBe(true);
        if (!uncheckPlan.ok) return;
        const active = uncheckPlan.checks.filter((entry) => entry.uncheckedAt === undefined);
        expect(active.map((entry) => entry.stepId)).toEqual(
          steps.slice(0, target - 1).map((step) => step.id),
        );
      },
    ),
    { numRuns: 60 },
  );
});

test("cocher la dernière étape valide la routine, et décocher annule cette validation du jour", () => {
  const steps = stepsOf(labels);
  const checked = checkStep({
    steps,
    checks: [],
    completions: [],
    stepId: stepAt(steps, 2).id,
    memberId: "alex",
    at: at(12),
    checkId: "cycle",
    timeZone: ZONE,
    today: DAY,
  });
  if (!checked.ok) throw new Error("coche impossible");
  expect(checked.completesTask).toBe(true);
  expect(checked.completion).toBeDefined();
  expect(checked.completion?.cycleId).toBe("cycle");

  const done = completion("cycle", 12);
  const unchecked = planStepUncheck({
    steps,
    checks: checked.checks,
    completions: [done],
    stepId: stepAt(steps, 2).id,
    memberId: "alex",
    at: at(13),
    timeZone: ZONE,
    today: DAY,
  });
  if (!unchecked.ok) throw new Error("décoche impossible");
  expect(unchecked.cancelsCompletion?.id).toBe("completion");
  expect(unchecked.checks.filter((entry) => entry.uncheckedAt === undefined)).toHaveLength(2);

  const past = completion("cycle", 8);
  const refused = planStepUncheck({
    steps,
    checks: checked.checks,
    completions: [past],
    stepId: stepAt(steps, 2).id,
    memberId: "alex",
    at: at(13),
    timeZone: ZONE,
    today: DAY.add({ days: 1 }),
  });
  expect(refused).toEqual({ ok: false, reason: "completion_not_today" });
});

test("un délai nul n'est jamais en retard, même longtemps après l'étape précédente", () => {
  const steps: readonly TaskStep[] = labels.map((label, index) => ({
    id: `step-${index + 1}`,
    position: index + 1,
    label,
    ownerId: "alex",
    delayMinutes: 0,
  }));
  const checks = [check("step-1", "cycle", 8)];
  const progress = stepProgress(steps, checks, [], at(22));
  expect(progress.currentStep?.id).toBe("step-2");
  expect(progress.isLate).toBe(false);
  expect(progress.reason).toContain("dans la foulée");
  expect(progress.reason).not.toContain("⏰");
});

test("un retard d'étape ne met jamais la routine en retard, sauf si elle l'était déjà", () => {
  // Routine prévue vendredi : mardi, elle n'est pas due. Le cycle actif la montre « À faire ».
  const future = routine({
    steps: stepsOf(labels),
    schedule: { kind: "weekdays", weekdays: [5] },
  });
  const checks = [check("step-1", "cycle", 8, { checkedAt: at(8) })];
  const state = taskStateWithSteps(future, at(18), ZONE, NAMES, {
    completions: [],
    stepChecks: checks,
  });
  expect(state.isDue).toBe(true);
  expect(state.section).toBe("todo");
  expect(state.reason).toContain("en retard depuis");

  // Routine déjà en retard (prévue la veille) : elle reste dans « En retard ».
  const late = routine({
    steps: stepsOf(labels),
    schedule: { kind: "weekdays", weekdays: [1] },
    startDate: DAY.subtract({ days: 7 }),
    scheduleEffectiveFrom: DAY.subtract({ days: 7 }),
  });
  const lateState = taskStateWithSteps(late, at(18), ZONE, NAMES, {
    completions: [],
    stepChecks: checks,
  });
  expect(lateState.section).toBe("late");
  expect(lateState.isOverdue).toBe(true);
});

test("pendant un cycle, la portée « Moi » suit l'owner de l'étape en cours", () => {
  const steps = stepsOf(labels, ["alex", "sam", "sam"]);
  const progress = stepProgress(steps, [check("step-1", "cycle", 8)], [], at(12));
  expect(progress.currentStep?.ownerId).toBe("sam");
  expect(taskScopeOwner(routine({ steps }), progress)).toBe("sam");

  const before = stepProgress(steps, [], [], at(12));
  expect(taskScopeOwner(routine({ steps }), before)).toBe("alex");

  const completed = stepProgress(
    steps,
    [check("step-1", "cycle", 8), check("step-2", "cycle", 9), check("step-3", "cycle", 10)],
    [completion("cycle", 10)],
    at(12),
  );
  expect(completed.isComplete).toBe(true);
  expect(taskScopeOwner(routine({ steps }), completed)).toBe("alex");
});

test("le cycle actif est le dernier cycle non validé, et un cycle validé reste affichable", () => {
  const steps = stepsOf(labels);
  const first = checkStep({
    steps,
    checks: [],
    completions: [],
    stepId: stepAt(steps, 0).id,
    memberId: "alex",
    at: at(9),
    checkId: "cycle-1",
    timeZone: ZONE,
    today: DAY,
  });
  if (!first.ok) throw new Error("coche impossible");
  const second = checkStep({
    steps,
    checks: first.checks,
    completions: [],
    stepId: stepAt(steps, 1).id,
    memberId: "sam",
    at: at(11),
    checkId: "cycle-2",
    timeZone: ZONE,
    today: DAY,
  });
  if (!second.ok) throw new Error("coche impossible");
  // Le cycle-1 est encore ouvert : cocher l'étape 2 continue le même cycle.
  expect(second.cycleId).toBe("cycle-1");
  expect(stepCycle(steps, second.checks, [])?.done).toBe(2);
});

// Garde l'import d'uncheckStep et array utilisés par les prochaines propriétés de rejeu.
test("décocher deux fois est sans effet et garde la première trace", () => {
  const steps = stepsOf(labels);
  const checked = checkStep({
    steps,
    checks: [],
    completions: [],
    stepId: stepAt(steps, 1).id,
    memberId: "alex",
    at: at(9),
    checkId: "cycle",
    timeZone: ZONE,
    today: DAY,
  });
  if (!checked.ok) throw new Error("coche impossible");
  const once = uncheckStep(checked.checks, steps, stepAt(steps, 1).id, "alex", at(10));
  const twice = uncheckStep(once, steps, stepAt(steps, 1).id, "alex", at(11));
  expect(twice).toEqual(once);
});

test("le jour local d'une coche reste celui du fuseau du foyer", () => {
  expect(localDay(Temporal.Instant.from("2026-11-24T23:30:00Z"), ZONE).toString()).toBe(
    "2026-11-25",
  );
});
