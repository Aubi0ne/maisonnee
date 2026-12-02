import { expect, test } from "bun:test";
import {
  isTaskEmoji,
  TASK_NOTES_MAX,
  TASK_TITLE_MAX,
  validateTaskDraft,
  type TaskDraft,
  type Weekday,
} from "../index";

function draft(overrides: Partial<TaskDraft> = {}): TaskDraft {
  return {
    title: "Lessive",
    emoji: "🧺",
    kind: "recurring",
    schedule: { kind: "weekdays", weekdays: [2] },
    weights: { execution: 2, thinking: 2 },
    ...overrides,
  };
}

test("le titre est rogné et borné à 1–80 caractères", () => {
  expect(validateTaskDraft(draft({ title: "   " }))).toBe("invalid_title");
  expect(validateTaskDraft(draft({ title: "a".repeat(TASK_TITLE_MAX) }))).toBeUndefined();
  expect(validateTaskDraft(draft({ title: "a".repeat(TASK_TITLE_MAX + 1) }))).toBe("invalid_title");
  expect(validateTaskDraft(draft({ title: "🧺".repeat(TASK_TITLE_MAX) }))).toBeUndefined();
  expect(validateTaskDraft(draft({ title: "🧺".repeat(TASK_TITLE_MAX + 1) }))).toBe(
    "invalid_title",
  );
});

test("les notes restent optionnelles et limitées à 500 caractères", () => {
  expect(validateTaskDraft(draft({ notes: undefined }))).toBeUndefined();
  expect(validateTaskDraft(draft({ notes: "   " }))).toBeUndefined();
  expect(validateTaskDraft(draft({ notes: "a".repeat(TASK_NOTES_MAX) }))).toBeUndefined();
  expect(validateTaskDraft(draft({ notes: "a".repeat(TASK_NOTES_MAX + 1) }))).toBe("invalid_notes");
});

test("une icône doit être un seul emoji, jamais du texte", () => {
  expect(isTaskEmoji("🧺")).toBe(true);
  expect(isTaskEmoji("🗑️")).toBe(true);
  expect(isTaskEmoji("🦊")).toBe(true);
  expect(isTaskEmoji("🧑‍🍳")).toBe(true);
  expect(isTaskEmoji("")).toBe(false);
  expect(isTaskEmoji("Lessive")).toBe(false);
  expect(isTaskEmoji("🧺🧺")).toBe(false);
  expect(isTaskEmoji("1")).toBe(false);
  expect(validateTaskDraft(draft({ emoji: "abc" }))).toBe("invalid_emoji");
  expect(validateTaskDraft(draft({ emoji: "🧺" }))).toBeUndefined();
});

test("une routine exige un rythme ou un délai max, avec leurs bornes", () => {
  expect(validateTaskDraft(draft({ schedule: undefined, maxDelayDays: undefined }))).toBe(
    "routine_needs_schedule_or_delay",
  );
  expect(validateTaskDraft(draft({ schedule: undefined, maxDelayDays: 1 }))).toBeUndefined();
  expect(validateTaskDraft(draft({ schedule: undefined, maxDelayDays: 365 }))).toBeUndefined();
  expect(validateTaskDraft(draft({ schedule: undefined, maxDelayDays: 0 }))).toBe(
    "invalid_max_delay",
  );
  expect(validateTaskDraft(draft({ schedule: undefined, maxDelayDays: 366 }))).toBe(
    "invalid_max_delay",
  );
  expect(validateTaskDraft(draft({ schedule: { kind: "weekdays", weekdays: [] } }))).toBe(
    "schedule_empty",
  );
  expect(validateTaskDraft(draft({ schedule: { kind: "interval", days: 0 } }))).toBe(
    "invalid_interval",
  );
  expect(validateTaskDraft(draft({ schedule: { kind: "interval", days: 366 } }))).toBe(
    "invalid_interval",
  );
  expect(
    validateTaskDraft(draft({ schedule: { kind: "weekdays", weekdays: [3] }, maxDelayDays: 14 })),
  ).toBeUndefined();
});

test("une ponctuelle n'accepte ni rythme ni délai max et peut rester sans échéance", () => {
  const once = draft({ kind: "once", schedule: undefined });
  expect(validateTaskDraft(once)).toBeUndefined();
  expect(
    validateTaskDraft({ ...once, dueDate: Temporal.PlainDate.from("2026-11-24") }),
  ).toBeUndefined();
  expect(validateTaskDraft({ ...once, schedule: { kind: "weekdays", weekdays: [3] } })).toBe(
    "routine_rule_on_once",
  );
  expect(validateTaskDraft({ ...once, maxDelayDays: 3 })).toBe("routine_rule_on_once");
  expect(validateTaskDraft({ ...draft(), dueDate: Temporal.PlainDate.from("2026-11-24") })).toBe(
    "due_date_on_routine",
  );
});

test("les poids d'exécution et de pensée restent entre 1 et 3", () => {
  expect(validateTaskDraft(draft({ weights: { execution: 1, thinking: 3 } }))).toBeUndefined();
  expect(validateTaskDraft(draft({ weights: { execution: 0 as 1, thinking: 2 } }))).toBe(
    "invalid_weight",
  );
  expect(validateTaskDraft(draft({ weights: { execution: 2, thinking: 4 as 1 } }))).toBe(
    "invalid_weight",
  );
});

test("un rythme de jours refuse les doublons et plus de sept jours", () => {
  expect(
    validateTaskDraft(
      draft({ schedule: { kind: "weekdays", weekdays: [2, 2, 2, 2, 2, 2, 2] as Weekday[] } }),
    ),
  ).toBe("invalid_weekdays");
  expect(
    validateTaskDraft(
      draft({ schedule: { kind: "weekdays", weekdays: [1, 2, 3, 4, 5, 6, 7, 1] as Weekday[] } }),
    ),
  ).toBe("invalid_weekdays");
});
