import { expect, test } from "bun:test";
import { taskStateFromView, type TasksPayload } from "../../modules/tasks";
import {
  addMember,
  addTestCompletion,
  addTestTask,
  createTestApp,
  signUpAdmin,
  type TestApp,
} from "../../testing";

const day = (value: string) => Temporal.PlainDate.from(value);

const alexId = async (t: TestApp, cookie: string) =>
  ((await (await t.send("/api/me", { cookie })).json()) as { member: { id: string } }).member.id;

const tasksOf = async (t: TestApp, cookie: string) =>
  (await (await t.send("/api/tasks", { cookie })).json()) as TasksPayload;

/** Alex admin et Sam membre, avec leurs identifiants. */
async function household() {
  const t = createTestApp();
  const alex = await signUpAdmin(t);
  const id = await alexId(t, alex.cookie);
  const sam = addMember(t, id, { name: "Sam", tint: 2 });
  return { t, alex: { ...alex, id }, sam };
}

test("GET /api/tasks exige une session", async () => {
  const t = createTestApp();

  const res = await t.send("/api/tasks");

  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ error: "unauthorized" });
});

test("GET /api/tasks donne le jour du foyer, les membres (anciens compris), la dernière validation et les validations du jour", async () => {
  const { t, alex, sam } = await household();
  const task = addTestTask(t, alex.id, {
    title: "Poubelle jaune",
    emoji: "🗑️",
    schedule: { kind: "weekdays", weekdays: [1] },
    scheduleEffectiveFrom: day("2026-11-02"),
  });
  addTestCompletion(t, task.id, alex.id, {
    id: "old-completion",
    at: Temporal.Instant.from("2026-11-16T09:00:00Z"),
  });
  const cancelled = addTestCompletion(t, task.id, alex.id, {
    id: "today-completion",
    at: Temporal.Instant.from("2026-11-24T08:30:00Z"),
  });
  const refused = await t.send(
    `/api/tasks/${task.id}/completions/${cancelled.completion.id}/cancel`,
    { method: "POST", cookie: alex.cookie },
  );
  expect(refused.status).toBe(200);

  const payload = await tasksOf(t, alex.cookie);

  expect(payload.today).toBe("2026-11-24");
  expect(payload.todayLabel).toBe("Mardi 24 novembre");
  expect(payload.timeZone).toBe("Europe/Paris");
  expect(payload.members).toEqual([
    { id: alex.id, name: "Alex", tint: 1, avatar: null, removed: false },
    { id: sam.memberId, name: "Sam", tint: 2, avatar: null, removed: false },
  ]);
  expect(payload.tasks).toHaveLength(1);
  const view = payload.tasks[0];
  if (!view) throw new Error("tâche absente");
  expect(view).toMatchObject({
    id: task.id,
    title: "Poubelle jaune",
    emoji: "🗑️",
    kind: "recurring",
    ownerId: alex.id,
    trigger: "auto",
    schedule: { kind: "weekdays", weekdays: [1] },
    startDate: "2026-11-02",
    scheduleEffectiveFrom: "2026-11-02",
    maxDelayDays: null,
    dueDate: null,
    lastCompletion: {
      id: "old-completion",
      completedByMemberId: alex.id,
      isHelp: false,
      cancelledAt: null,
    },
  });
  expect(view.todayCompletions).toEqual([
    expect.objectContaining({
      id: "today-completion",
      cancelledAt: "2026-11-24T08:00:00Z",
      cancelledByMemberId: alex.id,
    }),
  ]);
  expect(view.state).toEqual({
    isDue: true,
    isOverdue: true,
    isTomorrow: false,
    isDoneToday: false,
    section: "late",
    reason: "Prévue lundi",
    nextOccurrence: "2026-11-23",
    maxDueDate: null,
  });
});

test("POST /api/tasks/:id/complete est idempotent sur l'identifiant client et trace le coup de main", async () => {
  const { t, alex, sam } = await household();
  const mine = addTestTask(t, alex.id);
  const id = crypto.randomUUID();

  const first = await t.send(`/api/tasks/${mine.id}/complete`, {
    method: "POST",
    cookie: alex.cookie,
    json: { id },
  });
  const again = await t.send(`/api/tasks/${mine.id}/complete`, {
    method: "POST",
    cookie: alex.cookie,
    json: { id },
  });

  expect(first.status).toBe(201);
  expect(again.status).toBe(200);
  const firstBody = (await first.json()) as { completion: { id: string; isHelp: boolean } };
  expect(firstBody.completion).toMatchObject({ id, isHelp: false });
  expect(await again.json()).toEqual({
    completion: expect.objectContaining({ id, isHelp: false }),
  });

  const theirs = addTestTask(t, alex.id, { title: "Recharger le poêle", emoji: "🔥" });
  const help = await t.send(`/api/tasks/${theirs.id}/complete`, {
    method: "POST",
    cookie: sam.cookie,
    json: { id: crypto.randomUUID() },
  });
  expect(help.status).toBe(201);
  expect(((await help.json()) as { completion: { isHelp: boolean } }).completion.isHelp).toBe(true);

  const payload = await tasksOf(t, alex.cookie);
  const mineView = payload.tasks.find((task) => task.id === mine.id);
  const helpView = payload.tasks.find((task) => task.id === theirs.id);
  expect(mineView?.todayCompletions).toHaveLength(1);
  expect(mineView?.state.section).toBe("done");
  expect(mineView?.state.reason).toBe("Faite à 09:00");
  expect(helpView?.state.reason).toBe("Faite par Sam à 09:00 · coup de main");
});

test("annuler une validation du jour restaure exactement l'état d'avant", async () => {
  const { t, alex } = await household();
  const task = addTestTask(t, alex.id, {
    title: "Vaisselle du midi",
    emoji: "🍽️",
    kind: "once",
    schedule: undefined,
    dueDate: day("2026-11-24"),
  });
  const before = (await tasksOf(t, alex.cookie)).tasks[0]?.state;
  const completed = await t.send(`/api/tasks/${task.id}/complete`, {
    method: "POST",
    cookie: alex.cookie,
    json: { id: crypto.randomUUID() },
  });
  const body = (await completed.json()) as { completion: { id: string } };
  expect((await tasksOf(t, alex.cookie)).tasks[0]?.state.section).toBe("done");

  const cancelled = await t.send(`/api/tasks/${task.id}/completions/${body.completion.id}/cancel`, {
    method: "POST",
    cookie: alex.cookie,
  });

  expect(cancelled.status).toBe(200);
  const after = (await tasksOf(t, alex.cookie)).tasks[0];
  expect(after?.state).toEqual(before);
  expect(after?.state.section).toBe("todo");
  expect(after?.lastCompletion).toBeNull();
  expect(after?.todayCompletions).toEqual([
    expect.objectContaining({
      id: body.completion.id,
      cancelledAt: "2026-11-24T08:00:00Z",
      cancelledByMemberId: alex.id,
    }),
  ]);
});

test("annuler une validation d'un jour passé répond 409, même à la frontière du fuseau du foyer", async () => {
  const { t, alex } = await household();
  const task = addTestTask(t, alex.id);
  const past = addTestCompletion(t, task.id, alex.id, {
    id: "past",
    at: Temporal.Instant.from("2026-11-23T08:00:00Z"),
  });

  const res = await t.send(`/api/tasks/${task.id}/completions/${past.completion.id}/cancel`, {
    method: "POST",
    cookie: alex.cookie,
  });

  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "completion_not_today" });
  const view = (await tasksOf(t, alex.cookie)).tasks[0];
  expect(view?.lastCompletion?.id).toBe("past");

  // 22:30 UTC le 24 = 23:30 à Paris ; 23:30 UTC le 24 = 00:30 à Paris le 25 : le jour a changé.
  const border = addTestCompletion(t, task.id, alex.id, {
    id: "border",
    at: Temporal.Instant.from("2026-11-24T22:30:00Z"),
  });
  t.advance({ hours: 15, minutes: 30 });
  const borderRes = await t.send(
    `/api/tasks/${task.id}/completions/${border.completion.id}/cancel`,
    { method: "POST", cookie: alex.cookie },
  );
  expect(borderRes.status).toBe(409);
});

test("un identifiant de validation déjà pris par une autre tâche est refusé en 409", async () => {
  const { t, alex } = await household();
  const first = addTestTask(t, alex.id, { title: "Une" });
  const second = addTestTask(t, alex.id, { title: "Deux" });
  const id = crypto.randomUUID();
  await t.send(`/api/tasks/${first.id}/complete`, {
    method: "POST",
    cookie: alex.cookie,
    json: { id },
  });

  const res = await t.send(`/api/tasks/${second.id}/complete`, {
    method: "POST",
    cookie: alex.cookie,
    json: { id },
  });

  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "completion_exists" });
});

test("tâche ou validation inconnue : 404 ; identifiant client invalide : 400", async () => {
  const { t, alex } = await household();

  expect(
    (
      await t.send(`/api/tasks/${crypto.randomUUID()}/complete`, {
        method: "POST",
        cookie: alex.cookie,
        json: { id: crypto.randomUUID() },
      })
    ).status,
  ).toBe(404);
  expect(
    (
      await t.send(`/api/tasks/${crypto.randomUUID()}/completions/${crypto.randomUUID()}/cancel`, {
        method: "POST",
        cookie: alex.cookie,
      })
    ).status,
  ).toBe(404);

  const task = addTestTask(t, alex.id);
  const invalid = await t.send(`/api/tasks/${task.id}/complete`, {
    method: "POST",
    cookie: alex.cookie,
    json: { id: "pas-un-uuid" },
  });
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toEqual({ error: "invalid_input" });
});

test("retirer un membre transfère ses tâches à l'admin, sans effacer son nom de l'historique", async () => {
  const { t, alex, sam } = await household();
  const transferred = addTestTask(t, sam.memberId, {
    title: "Arroser les plantes",
    emoji: "🪴",
  });
  const helped = addTestTask(t, alex.id, { title: "Sortir les cartons", emoji: "📦" });
  addTestCompletion(t, helped.id, sam.memberId, {
    id: "sam-completion",
    at: Temporal.Instant.from("2026-11-24T07:00:00Z"),
  });

  const removed = await t.send(`/api/members/${sam.memberId}`, {
    method: "DELETE",
    cookie: alex.cookie,
  });
  expect(removed.status).toBe(204);

  const payload = await tasksOf(t, alex.cookie);
  const moved = payload.tasks.find((task) => task.id === transferred.id);
  const help = payload.tasks.find((task) => task.id === helped.id);
  expect(moved?.ownerId).toBe(alex.id);
  expect(help?.lastCompletion?.completedByMemberId).toBe(sam.memberId);
  expect(help?.state.reason).toBe("Faite par Sam à 08:00 · coup de main");
  expect(payload.members.map((member) => member.name)).toEqual(["Alex", "Sam"]);
});

test("GET /api/tasks préserve la couverture d'une validation anticipée faite la veille", async () => {
  const { t, alex } = await household();
  const task = addTestTask(t, alex.id, {
    title: "Courses (Jow)",
    emoji: "🛒",
    schedule: { kind: "weekdays", weekdays: [3] },
    startDate: day("2026-11-04"),
    scheduleEffectiveFrom: day("2026-11-04"),
  });
  addTestCompletion(t, task.id, alex.id, {
    id: "prev-wednesday",
    at: Temporal.Instant.from("2026-11-18T10:00:00Z"),
  });
  const early = await t.send(`/api/tasks/${task.id}/complete`, {
    method: "POST",
    cookie: alex.cookie,
    json: { id: crypto.randomUUID() },
  });
  expect(early.status).toBe(201);

  t.advance({ hours: 24 });
  const payload = await tasksOf(t, alex.cookie);
  const view = payload.tasks[0];
  if (!view) throw new Error("tâche absente");
  expect(view.priorCoveredThrough).toBe("2026-11-25");
  expect(view.state.section).toBe("hidden");

  const names = new Map(payload.members.map((member) => [member.id, member.name]));
  const clientState = taskStateFromView(
    view,
    Temporal.PlainDate.from(payload.today),
    payload.timeZone,
    names,
  );
  expect({
    isDue: clientState.isDue,
    isOverdue: clientState.isOverdue,
    isTomorrow: clientState.isTomorrow,
    isDoneToday: clientState.isDoneToday,
    section: clientState.section,
    reason: clientState.reason,
    nextOccurrence: clientState.nextOccurrence?.toString() ?? null,
    maxDueDate: clientState.maxDueDate?.toString() ?? null,
  }).toEqual(view.state);
});
