import { expect, test } from "bun:test";
import type { TaskActivityPayload, TasksPayload, TaskView } from "../../modules/tasks";
import {
  addMember,
  addTestTask,
  createTestApp,
  signUpAdmin,
  TEST_NOW,
  type TestApp,
} from "../../testing";

const currentMemberId = async (t: TestApp, cookie: string) =>
  ((await (await t.send("/api/me", { cookie })).json()) as { member: { id: string } }).member.id;

const tasksOf = async (t: TestApp, cookie: string) =>
  (await (await t.send("/api/tasks", { cookie })).json()) as TasksPayload;

function replaceStep<
  T extends { readonly label: string; readonly delayMinutes: number; readonly ownerId: string },
>(steps: readonly T[], index: number, patch: Partial<T>): readonly T[] {
  const next = [...steps];
  const current = next[index];
  if (current) next[index] = { ...current, ...patch };
  return next;
}

const viewStep = (task: TaskView, index: number) => {
  const step = task.steps[index];
  if (!step) throw new Error(`Étape absente à l'index ${index}`);
  return step;
};

const taskOf = (payload: TasksPayload, id: string): TaskView => {
  const view = payload.tasks.find((task) => task.id === id);
  if (!view) throw new Error("tâche absente");
  return view;
};

async function household() {
  const t = createTestApp();
  const alex = await signUpAdmin(t);
  const id = await currentMemberId(t, alex.cookie);
  const sam = addMember(t, id, { name: "Sam", tint: 2 });
  return { t, alex: { ...alex, id }, sam };
}

const createLesson = (t: TestApp, cookie: string, steps: unknown, extra: object = {}) =>
  t.send("/api/tasks", {
    method: "POST",
    cookie,
    json: {
      title: "Lessive",
      emoji: "🧺",
      kind: "recurring",
      schedule: { kind: "weekdays", weekdays: [2, 5] },
      steps,
      ...extra,
    },
  });

const stepsOf = (samId: string, alexId: string) => [
  { label: "Corbeille → machine", ownerId: samId, delayMinutes: 0 },
  { label: "Étendre", ownerId: alexId, delayMinutes: 120 },
  { label: "Ranger", ownerId: alexId, delayMinutes: 1440 },
];

test("POST /api/tasks accepte 0 ou 2 à 10 étapes et refuse une seule étape ou une ponctuelle", async () => {
  const { t, alex, sam } = await household();

  const empty = await createLesson(t, alex.cookie, []);
  expect(empty.status).toBe(201);
  expect(((await empty.json()) as { task: TaskView }).task.steps).toEqual([]);

  const valid = await createLesson(t, alex.cookie, stepsOf(sam.memberId, alex.id));
  expect(valid.status).toBe(201);

  const one = await createLesson(t, alex.cookie, [stepsOf(sam.memberId, alex.id)[0]]);
  expect(one.status).toBe(400);
  expect(await one.json()).toEqual({ error: "step_count_invalid" });

  const many = await createLesson(
    t,
    alex.cookie,
    Array.from({ length: 11 }, (_, index) => ({
      label: `Étape ${index + 1}`,
      ownerId: alex.id,
      delayMinutes: 0,
    })),
  );
  expect(many.status).toBe(400);
  expect(await many.json()).toEqual({ error: "step_count_invalid" });

  const once = await createLesson(t, alex.cookie, stepsOf(sam.memberId, alex.id), {
    kind: "once",
    schedule: undefined,
    dueDate: "2026-11-24",
  });
  expect(once.status).toBe(400);
  expect(await once.json()).toEqual({ error: "steps_on_once" });

  const label = await createLesson(
    t,
    alex.cookie,
    replaceStep(stepsOf(sam.memberId, alex.id), 1, { label: "   " }),
  );
  expect(label.status).toBe(400);
  expect(await label.json()).toEqual({ error: "invalid_step_label" });

  const delay = await createLesson(
    t,
    alex.cookie,
    replaceStep(stepsOf(sam.memberId, alex.id), 1, { delayMinutes: 10_081 }),
  );
  expect(delay.status).toBe(400);
  expect(await delay.json()).toEqual({ error: "invalid_step_delay" });

  const owner = await createLesson(
    t,
    alex.cookie,
    replaceStep(stepsOf(sam.memberId, alex.id), 1, { ownerId: crypto.randomUUID() }),
  );
  expect(owner.status).toBe(400);
  expect(await owner.json()).toEqual({ error: "invalid_step_owner" });
});

test("GET /api/tasks renvoie les étapes et les coches du dernier cycle", async () => {
  const { t, alex, sam } = await household();
  const res = await createLesson(t, alex.cookie, stepsOf(sam.memberId, alex.id));
  const created = ((await res.json()) as { task: TaskView }).task;
  expect(created.steps.map((step) => step.position)).toEqual([1, 2, 3]);
  expect(created.steps[0]?.delayMinutes).toBe(0);
  expect(created.steps[1]?.delayMinutes).toBe(120);

  const first = await createTaskStepCheck(t, alex.cookie, created.id, viewStep(created, 0).id);
  expect(first.status).toBe(201);

  const payload = await tasksOf(t, alex.cookie);
  const view = taskOf(payload, created.id);
  expect(payload.now).toBe(TEST_NOW.toString());
  expect(view.stepChecks).toEqual([
    expect.objectContaining({
      stepId: viewStep(created, 0).id,
      checkedByMemberId: alex.id,
      isHelp: true,
      uncheckedAt: null,
    }),
  ]);
  expect(view.cycle).toMatchObject({
    done: 1,
    total: 3,
    currentStepId: viewStep(created, 1).id,
    completed: false,
  });
});

test("cocher la dernière étape valide la routine et décocher annule cette validation du jour", async () => {
  const { t, alex, sam } = await household();
  const res = await createLesson(t, alex.cookie, stepsOf(sam.memberId, alex.id));
  const task = ((await res.json()) as { task: TaskView }).task;

  const checked = await createTaskStepCheck(t, alex.cookie, task.id, viewStep(task, 2).id);
  expect(checked.status).toBe(201);
  const done = ((await checked.json()) as { task: TaskView }).task;
  expect(done.state.section).toBe("done");
  expect(done.cycle).toMatchObject({ done: 3, completed: true });
  expect(done.stepChecks).toHaveLength(3);

  const payload = await tasksOf(t, alex.cookie);
  expect(taskOf(payload, task.id).lastCompletion).toMatchObject({
    completedByMemberId: alex.id,
    cycleId: done.cycle?.id ?? null,
  });

  const unchecked = await t.send(`/api/tasks/${task.id}/steps/${viewStep(task, 1).id}/uncheck`, {
    method: "POST",
    cookie: alex.cookie,
  });
  expect(unchecked.status).toBe(200);
  const reopened = ((await unchecked.json()) as { task: TaskView }).task;
  expect(reopened.state.section).toBe("todo");
  expect(reopened.cycle).toMatchObject({ done: 1, completed: false });
  expect(reopened.todayCompletions).toEqual([
    expect.objectContaining({ cancelledAt: TEST_NOW.toString() }),
  ]);
});

test("décocher une routine validée un jour passé répond 409", async () => {
  const { t, alex, sam } = await household();
  const res = await createLesson(t, alex.cookie, stepsOf(sam.memberId, alex.id));
  const task = ((await res.json()) as { task: TaskView }).task;
  await createTaskStepCheck(t, alex.cookie, task.id, viewStep(task, 2).id);

  t.advance({ hours: 24 });
  const res2 = await t.send(`/api/tasks/${task.id}/steps/${viewStep(task, 2).id}/uncheck`, {
    method: "POST",
    cookie: alex.cookie,
  });
  expect(res2.status).toBe(409);
  expect(await res2.json()).toEqual({ error: "completion_not_today" });
});

test("la coche est idempotente, trace le coup de main et refuse un identifiant déjà pris", async () => {
  const { t, alex, sam } = await household();
  const res = await createLesson(t, alex.cookie, stepsOf(sam.memberId, alex.id));
  const task = ((await res.json()) as { task: TaskView }).task;
  const id = crypto.randomUUID();

  const first = await t.send(`/api/tasks/${task.id}/steps/${viewStep(task, 0).id}/check`, {
    method: "POST",
    cookie: alex.cookie,
    json: { id },
  });
  const again = await t.send(`/api/tasks/${task.id}/steps/${viewStep(task, 0).id}/check`, {
    method: "POST",
    cookie: alex.cookie,
    json: { id },
  });
  expect(first.status).toBe(201);
  expect(again.status).toBe(200);

  const other = addTestTask(t, alex.id);
  const conflict = await t.send(`/api/tasks/${other.id}/steps/${viewStep(task, 1).id}/check`, {
    method: "POST",
    cookie: alex.cookie,
    json: { id },
  });
  expect(conflict.status).toBe(409);
});

test("modifier la liste d'étapes remet le cycle en cours à zéro", async () => {
  const { t, alex, sam } = await household();
  const res = await createLesson(t, alex.cookie, stepsOf(sam.memberId, alex.id));
  const task = ((await res.json()) as { task: TaskView }).task;
  await createTaskStepCheck(t, alex.cookie, task.id, viewStep(task, 1).id);

  const patch = await t.send(`/api/tasks/${task.id}`, {
    method: "PATCH",
    cookie: alex.cookie,
    json: {
      steps: [
        { id: viewStep(task, 2).id, label: "Ranger", ownerId: alex.id, delayMinutes: 0 },
        { id: viewStep(task, 1).id, label: "Étendre", ownerId: alex.id, delayMinutes: 120 },
        {
          id: viewStep(task, 0).id,
          label: "Corbeille → machine",
          ownerId: sam.memberId,
          delayMinutes: 0,
        },
      ],
    },
  });
  expect(patch.status).toBe(200);
  const payload = await tasksOf(t, alex.cookie);
  const view = taskOf(payload, task.id);
  expect(view.steps.map((step) => step.label)).toEqual([
    "Ranger",
    "Étendre",
    "Corbeille → machine",
  ]);
  expect(view.cycle).toMatchObject({ done: 0, currentStepId: view.steps[0]?.id, completed: false });
  expect(view.stepChecks.every((check) => check.uncheckedAt !== null)).toBe(true);
});

test("l'activité inclut les coches et décoches d'étapes dans les 20 dernières entrées", async () => {
  const { t, alex, sam } = await household();
  const res = await createLesson(t, alex.cookie, stepsOf(sam.memberId, alex.id));
  const task = ((await res.json()) as { task: TaskView }).task;
  await createTaskStepCheck(t, alex.cookie, task.id, viewStep(task, 0).id);
  await t.send(`/api/tasks/${task.id}/steps/${viewStep(task, 0).id}/uncheck`, {
    method: "POST",
    cookie: alex.cookie,
  });

  const activity = (await (
    await t.send(`/api/tasks/${task.id}/activity`, { cookie: alex.cookie })
  ).json()) as TaskActivityPayload;

  expect(activity.entries).toHaveLength(2);
  expect(activity.entries[0]).toMatchObject({
    stepLabel: "Corbeille → machine",
    action: "unchecked",
    completedBy: { id: alex.id, name: "Alex" },
  });
  expect(activity.entries[1]).toMatchObject({
    stepLabel: "Corbeille → machine",
    action: "checked",
  });
});

test("une validation créée par la dernière étape s'annule en décochant, pas depuis l'activité", async () => {
  const { t, alex, sam } = await household();
  const res = await createLesson(t, alex.cookie, stepsOf(sam.memberId, alex.id));
  const task = ((await res.json()) as { task: TaskView }).task;
  const checked = await createTaskStepCheck(t, alex.cookie, task.id, viewStep(task, 2).id);
  const completion = ((await checked.json()) as { task: TaskView }).task.lastCompletion;
  if (!completion) throw new Error("validation attendue");

  const activity = (await (
    await t.send(`/api/tasks/${task.id}/activity`, { cookie: alex.cookie })
  ).json()) as TaskActivityPayload;
  expect(activity.entries.find((entry) => entry.id === completion.id)).toMatchObject({
    cancellable: false,
  });

  const cancel = await t.send(`/api/tasks/${task.id}/completions/${completion.id}/cancel`, {
    method: "POST",
    cookie: alex.cookie,
  });
  expect(cancel.status).toBe(409);
  expect(await cancel.json()).toEqual({ error: "completion_linked_to_steps" });

  const unchecked = await t.send(`/api/tasks/${task.id}/steps/${viewStep(task, 2).id}/uncheck`, {
    method: "POST",
    cookie: alex.cookie,
  });
  expect(unchecked.status).toBe(200);
  const reopened = ((await unchecked.json()) as { task: TaskView }).task;
  expect(reopened.cycle).toMatchObject({ completed: false });
  expect(reopened.todayCompletions[0]).toMatchObject({ cancelledAt: TEST_NOW.toString() });
});

test("retirer un membre transfère aussi ses étapes à l'admin", async () => {
  const { t, alex, sam } = await household();
  const res = await createLesson(t, alex.cookie, stepsOf(sam.memberId, alex.id));
  const task = ((await res.json()) as { task: TaskView }).task;

  const removed = await t.send(`/api/members/${sam.memberId}`, {
    method: "DELETE",
    cookie: alex.cookie,
  });
  expect(removed.status).toBe(204);

  const payload = await tasksOf(t, alex.cookie);
  expect(taskOf(payload, task.id).steps.map((step) => step.ownerId)).toEqual([
    alex.id,
    alex.id,
    alex.id,
  ]);
});

function createTaskStepCheck(t: TestApp, cookie: string, taskId: string, stepId: string) {
  return t.send(`/api/tasks/${taskId}/steps/${stepId}/check`, {
    method: "POST",
    cookie,
    json: { id: crypto.randomUUID() },
  });
}
