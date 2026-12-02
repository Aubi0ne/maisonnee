import { expect, test } from "bun:test";
import {
  TASK_NOTES_MAX,
  TASK_TITLE_MAX,
  taskStateFromView,
  type TasksPayload,
  type TaskView,
} from "../../modules/tasks";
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

const createTaskApi = (t: TestApp, cookie: string, json: unknown) =>
  t.send("/api/tasks", { method: "POST", cookie, json });

const patchTaskApi = (t: TestApp, cookie: string, taskId: string, json: unknown) =>
  t.send(`/api/tasks/${taskId}`, { method: "PATCH", cookie, json });

test("POST /api/tasks crée une routine pour le membre connecté avec les défauts du domaine", async () => {
  const { t, alex } = await household();

  const res = await createTaskApi(t, alex.cookie, {
    title: "  Aérer le salon  ",
    emoji: "🪟",
    kind: "recurring",
    maxDelayDays: 3,
  });

  expect(res.status).toBe(201);
  const { task } = (await res.json()) as { task: TaskView };
  expect(task).toMatchObject({
    title: "Aérer le salon",
    emoji: "🪟",
    kind: "recurring",
    ownerId: alex.id,
    trigger: "manual",
    weights: { execution: 2, thinking: 2 },
    schedule: null,
    startDate: "2026-11-24",
    scheduleEffectiveFrom: "2026-11-24",
    maxDelayDays: 3,
    dueDate: null,
    notes: null,
  });
  expect(task.state.section).toBe("todo");

  const payload = await tasksOf(t, alex.cookie);
  expect(payload.tasks.map((entry) => entry.id)).toEqual([task.id]);
});

test("POST /api/tasks crée une ponctuelle avec échéance, notes et owner explicite", async () => {
  const { t, alex, sam } = await household();

  const res = await createTaskApi(t, alex.cookie, {
    title: "Réparer la porte",
    emoji: "🚪",
    kind: "once",
    ownerId: sam.memberId,
    dueDate: "2026-11-25",
    notes: "Le loquet frotte",
    trigger: "auto",
    weights: { execution: 3, thinking: 1 },
  });

  expect(res.status).toBe(201);
  const { task } = (await res.json()) as { task: TaskView };
  expect(task).toMatchObject({
    kind: "once",
    ownerId: sam.memberId,
    dueDate: "2026-11-25",
    notes: "Le loquet frotte",
    trigger: "auto",
    weights: { execution: 3, thinking: 1 },
    schedule: null,
    maxDelayDays: null,
  });
  expect(task.state.section).toBe("tomorrow");
});

test("POST /api/tasks refuse les entrées hors bornes et les règles violées", async () => {
  const { t, alex } = await household();

  const cases: readonly { readonly json: Record<string, unknown>; readonly error: string }[] = [
    { json: { title: "   " }, error: "invalid_title" },
    { json: { title: "a".repeat(TASK_TITLE_MAX + 1) }, error: "invalid_title" },
    { json: { notes: "a".repeat(TASK_NOTES_MAX + 1) }, error: "invalid_notes" },
    { json: { emoji: "Lessive" }, error: "invalid_emoji" },
    {
      json: { maxDelayDays: undefined, schedule: undefined },
      error: "routine_needs_schedule_or_delay",
    },
    { json: { schedule: { kind: "interval", days: 0 } }, error: "invalid_interval" },
    { json: { maxDelayDays: 366 }, error: "invalid_max_delay" },
    { json: { weights: { execution: 4, thinking: 2 } }, error: "invalid_weight" },
    { json: { ownerId: crypto.randomUUID() }, error: "invalid_owner" },
  ];

  for (const entry of cases) {
    const res = await createTaskApi(t, alex.cookie, {
      title: "Lessive",
      emoji: "🧺",
      kind: "recurring",
      schedule: { kind: "weekdays", weekdays: [2] },
      ...entry.json,
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: entry.error });
  }

  const onceWithRhythm = await createTaskApi(t, alex.cookie, {
    title: "Vaisselle",
    emoji: "🍽️",
    kind: "once",
    schedule: { kind: "weekdays", weekdays: [2] },
  });
  expect(onceWithRhythm.status).toBe(400);
  expect(await onceWithRhythm.json()).toEqual({ error: "routine_rule_on_once" });

  const malformed = await createTaskApi(t, alex.cookie, { title: "Sans type", emoji: "🧺" });
  expect(malformed.status).toBe(400);
  expect(await malformed.json()).toEqual({ error: "invalid_input" });
});

test("POST /api/tasks refuse un owner qui n'est plus un membre actif du foyer", async () => {
  const { t, alex, sam } = await household();
  const removed = await t.send(`/api/members/${sam.memberId}`, {
    method: "DELETE",
    cookie: alex.cookie,
  });
  expect(removed.status).toBe(204);

  const res = await createTaskApi(t, alex.cookie, {
    title: "Sortir les cartons",
    emoji: "📦",
    kind: "recurring",
    maxDelayDays: 2,
    ownerId: sam.memberId,
  });

  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "invalid_owner" });
});

test("tout membre actif modifie n'importe quelle tâche du foyer", async () => {
  const { t, alex, sam } = await household();
  const task = addTestTask(t, alex.id, { title: "Lancer le Roomba", emoji: "🧹" });

  const res = await patchTaskApi(t, sam.cookie, task.id, {
    title: "Lancer le Roomba partout",
    ownerId: sam.memberId,
    weights: { execution: 3, thinking: 1 },
    notes: "Sous les meubles",
    trigger: "auto",
  });

  expect(res.status).toBe(200);
  const { task: updated } = (await res.json()) as { task: TaskView };
  expect(updated).toMatchObject({
    id: task.id,
    title: "Lancer le Roomba partout",
    ownerId: sam.memberId,
    weights: { execution: 3, thinking: 1 },
    notes: "Sous les meubles",
    trigger: "auto",
    // Le rythme n'a pas changé : la date d'effet est conservée.
    scheduleEffectiveFrom: "2026-11-24",
  });
});

test("changer le rythme réinitialise la date d'effet à aujourd'hui, dans le fuseau du foyer", async () => {
  const { t, alex } = await household();
  const task = addTestTask(t, alex.id, {
    schedule: { kind: "weekdays", weekdays: [2] },
    startDate: day("2026-11-01"),
    scheduleEffectiveFrom: day("2026-11-01"),
  });

  const res = await patchTaskApi(t, alex.cookie, task.id, {
    schedule: { kind: "interval", days: 10 },
    startDate: "2026-11-20",
  });

  expect(res.status).toBe(200);
  const { task: updated } = (await res.json()) as { task: TaskView };
  expect(updated.schedule).toEqual({ kind: "interval", days: 10 });
  expect(updated.startDate).toBe("2026-11-20");
  expect(updated.scheduleEffectiveFrom).toBe("2026-11-24");
});

test("PATCH d'une date de départ seule ne déplace pas la date d'effet d'une routine à jours fixes", async () => {
  const { t, alex } = await household();
  const task = addTestTask(t, alex.id, {
    schedule: { kind: "weekdays", weekdays: [2] },
    startDate: day("2026-11-01"),
    scheduleEffectiveFrom: day("2026-11-01"),
  });

  const res = await patchTaskApi(t, alex.cookie, task.id, { startDate: "2026-11-20" });

  expect(res.status).toBe(200);
  const { task: updated } = (await res.json()) as { task: TaskView };
  expect(updated.startDate).toBe("2026-11-20");
  expect(updated.scheduleEffectiveFrom).toBe("2026-11-01");
});

test("PATCH d'une date de départ seule ne déplace pas la date d'effet d'une routine sans rythme", async () => {
  const { t, alex } = await household();
  const task = addTestTask(t, alex.id, {
    schedule: undefined,
    maxDelayDays: 3,
    startDate: day("2026-11-01"),
    scheduleEffectiveFrom: day("2026-11-01"),
  });

  const res = await patchTaskApi(t, alex.cookie, task.id, { startDate: "2026-11-20" });

  expect(res.status).toBe(200);
  const { task: updated } = (await res.json()) as { task: TaskView };
  expect(updated.startDate).toBe("2026-11-20");
  expect(updated.scheduleEffectiveFrom).toBe("2026-11-01");
});

test("passer à l'intervalle sans date de départ ancre la tâche sur aujourd'hui", async () => {
  const { t, alex } = await household();
  const task = addTestTask(t, alex.id, {
    schedule: { kind: "weekdays", weekdays: [2] },
    startDate: day("2026-11-01"),
    scheduleEffectiveFrom: day("2026-11-01"),
  });
  t.advance({ hours: 24 });

  const res = await patchTaskApi(t, alex.cookie, task.id, {
    schedule: { kind: "interval", days: 10 },
  });

  expect(res.status).toBe(200);
  const { task: updated } = (await res.json()) as { task: TaskView };
  expect(updated.schedule).toEqual({ kind: "interval", days: 10 });
  expect(updated.startDate).toBe("2026-11-25");
  expect(updated.scheduleEffectiveFrom).toBe("2026-11-25");
});

test("PATCH /api/tasks/:id refuse un changement de type et laisse les autres règles s'appliquer", async () => {
  const { t, alex } = await household();
  const task = addTestTask(t, alex.id);

  const changed = await patchTaskApi(t, alex.cookie, task.id, { kind: "once" });
  expect(changed.status).toBe(400);
  expect(await changed.json()).toEqual({ error: "kind_immutable" });

  const cleared = await patchTaskApi(t, alex.cookie, task.id, {
    schedule: null,
    maxDelayDays: null,
  });
  expect(cleared.status).toBe(400);
  expect(await cleared.json()).toEqual({ error: "routine_needs_schedule_or_delay" });

  const tooLong = await patchTaskApi(t, alex.cookie, task.id, {
    title: "a".repeat(TASK_TITLE_MAX + 1),
  });
  expect(tooLong.status).toBe(400);
  expect(await tooLong.json()).toEqual({ error: "invalid_title" });

  const stillThere = (await tasksOf(t, alex.cookie)).tasks[0];
  expect(stillThere?.title).toBe("Lessive");
  expect(stillThere?.schedule).toEqual({ kind: "weekdays", weekdays: [2] });
});

test("PATCH /api/tasks/:id efface des notes avec null et refuse un ancien membre comme owner", async () => {
  const { t, alex, sam } = await household();
  const task = addTestTask(t, alex.id, { notes: "Un rappel" });
  expect(task.notes).toBe("Un rappel");

  const cleared = await patchTaskApi(t, alex.cookie, task.id, { notes: null });
  expect(cleared.status).toBe(200);
  expect(((await cleared.json()) as { task: TaskView }).task.notes).toBeNull();

  const removed = await t.send(`/api/members/${sam.memberId}`, {
    method: "DELETE",
    cookie: alex.cookie,
  });
  expect(removed.status).toBe(204);
  const invalid = await patchTaskApi(t, alex.cookie, task.id, { ownerId: sam.memberId });
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toEqual({ error: "invalid_owner" });
});

test("PATCH /api/tasks/:id répond 404 pour une tâche inconnue et 401 sans session", async () => {
  const { t, alex } = await household();
  const task = addTestTask(t, alex.id);

  expect(
    (await patchTaskApi(t, alex.cookie, crypto.randomUUID(), { title: "Ailleurs" })).status,
  ).toBe(404);
  expect((await patchTaskApi(t, "", task.id, { title: "Ailleurs" })).status).toBe(401);
  expect((await createTaskApi(t, "", { title: "Rien", emoji: "🧺", kind: "once" })).status).toBe(
    401,
  );
});

test("POST /api/tasks refuse une date à annotation de calendrier non ISO", async () => {
  const { t, alex } = await household();

  const once = await createTaskApi(t, alex.cookie, {
    title: "Vaisselle",
    emoji: "🍽️",
    kind: "once",
    dueDate: "2026-11-25[u-ca=hebrew]",
  });
  expect(once.status).toBe(400);
  expect(await once.json()).toEqual({ error: "invalid_input" });

  const patch = await patchTaskApi(t, alex.cookie, addTestTask(t, alex.id).id, {
    startDate: "2026-11-25[u-ca=hebrew]",
  });
  expect(patch.status).toBe(400);
  expect(await patch.json()).toEqual({ error: "invalid_input" });
});

test("POST /api/tasks refuse des jours de semaine dupliqués ou trop nombreux", async () => {
  const { t, alex } = await household();

  for (const weekdays of [
    [2, 2],
    [1, 2, 3, 4, 5, 6, 7, 1],
    [2, 2, 2, 2, 2, 2, 2],
  ]) {
    const res = await createTaskApi(t, alex.cookie, {
      title: "Lessive",
      emoji: "🧺",
      kind: "recurring",
      schedule: { kind: "weekdays", weekdays },
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_input" });
  }
});

test("POST /api/tasks ancre une routine à une date de départ passée sans la rendre en retard", async () => {
  const { t, alex } = await household();

  const res = await createTaskApi(t, alex.cookie, {
    title: "Nettoyer le filtre",
    emoji: "🧽",
    kind: "recurring",
    schedule: { kind: "interval", days: 7 },
    startDate: "2026-11-01",
  });

  expect(res.status).toBe(201);
  const { task } = (await res.json()) as { task: TaskView };
  expect(task.startDate).toBe("2026-11-01");
  expect(task.scheduleEffectiveFrom).toBe("2026-11-24");
  expect(task.state.isOverdue).toBe(false);
  expect(task.state.section).toBe("hidden");
});
