import { expect, test } from "bun:test";
import type { TaskActivityPayload, TasksPayload } from "../../modules/tasks";
import {
  addMember,
  addTestCompletion,
  addTestTask,
  createTestApp,
  signUpAdmin,
  type TestApp,
} from "../../testing";

const alexId = async (t: TestApp, cookie: string) =>
  ((await (await t.send("/api/me", { cookie })).json()) as { member: { id: string } }).member.id;

const tasksOf = async (t: TestApp, cookie: string) =>
  (await (await t.send("/api/tasks", { cookie })).json()) as TasksPayload;

const activityOf = (t: TestApp, cookie: string | undefined, taskId: string) =>
  t.send(`/api/tasks/${taskId}/activity`, { cookie });

const remove = (t: TestApp, cookie: string | undefined, taskId: string) =>
  t.send(`/api/tasks/${taskId}`, { method: "DELETE", cookie });

const restore = (t: TestApp, cookie: string | undefined, taskId: string) =>
  t.send(`/api/tasks/${taskId}/restore`, { method: "POST", cookie });

/** Alex admin et Sam membre, avec leurs identifiants. */
async function household() {
  const t = createTestApp();
  const alex = await signUpAdmin(t);
  const id = await alexId(t, alex.cookie);
  const sam = addMember(t, id, { name: "Sam", tint: 2 });
  return { t, alex: { ...alex, id }, sam };
}

test("l'activité d'une tâche liste les 20 dernières validations, de la plus récente à la plus ancienne", async () => {
  const { t, alex } = await household();
  const task = addTestTask(t, alex.id, { schedule: { kind: "interval", days: 1 } });
  const start = Temporal.Instant.from("2026-10-01T08:00:00Z");
  for (let index = 0; index < 25; index += 1) {
    addTestCompletion(t, task.id, alex.id, {
      id: `c-${String(index).padStart(2, "0")}`,
      at: start.add({ hours: 24 * index }),
    });
  }

  const res = await activityOf(t, alex.cookie, task.id);

  expect(res.status).toBe(200);
  const payload = (await res.json()) as TaskActivityPayload;
  expect(payload.taskId).toBe(task.id);
  expect(payload.today).toBe("2026-11-24");
  expect(payload.timeZone).toBe("Europe/Paris");
  expect(payload.entries).toHaveLength(20);
  expect(payload.entries[0]?.id).toBe("c-24");
  expect(payload.entries.at(-1)?.id).toBe("c-05");
});

test("l'activité trace coups de main et annulations, et seule la validation du jour est annulable", async () => {
  const { t, alex, sam } = await household();
  const task = addTestTask(t, alex.id, { schedule: { kind: "interval", days: 1 } });
  addTestCompletion(t, task.id, sam.memberId, {
    id: "yesterday",
    at: Temporal.Instant.from("2026-11-23T09:00:00Z"),
  });
  addTestCompletion(t, task.id, alex.id, {
    id: "cancelled",
    at: Temporal.Instant.from("2026-11-24T06:00:00Z"),
  });
  await t.send(`/api/tasks/${task.id}/completions/cancelled/cancel`, {
    method: "POST",
    cookie: sam.cookie,
  });
  addTestCompletion(t, task.id, alex.id, {
    id: "today",
    at: Temporal.Instant.from("2026-11-24T07:00:00Z"),
  });

  const payload = (await (await activityOf(t, sam.cookie, task.id)).json()) as TaskActivityPayload;

  expect(payload.entries).toEqual([
    {
      id: "today",
      completedAt: "2026-11-24T07:00:00Z",
      completedBy: { id: alex.id, name: "Alex", tint: 1, avatar: null, removed: false },
      isHelp: false,
      cancelledAt: null,
      cancelledBy: null,
      cancellable: true,
    },
    {
      id: "cancelled",
      completedAt: "2026-11-24T06:00:00Z",
      completedBy: { id: alex.id, name: "Alex", tint: 1, avatar: null, removed: false },
      isHelp: false,
      cancelledAt: "2026-11-24T08:00:00Z",
      cancelledBy: { id: sam.memberId, name: "Sam", tint: 2, avatar: null, removed: false },
      cancellable: false,
    },
    {
      id: "yesterday",
      completedAt: "2026-11-23T09:00:00Z",
      completedBy: { id: sam.memberId, name: "Sam", tint: 2, avatar: null, removed: false },
      isHelp: true,
      cancelledAt: null,
      cancelledBy: null,
      cancellable: false,
    },
  ]);
});

test("l'activité garde le nom d'un ancien membre retiré du foyer", async () => {
  const { t, alex, sam } = await household();
  const task = addTestTask(t, alex.id);
  addTestCompletion(t, task.id, sam.memberId, {
    id: "by-sam",
    at: Temporal.Instant.from("2026-11-20T09:00:00Z"),
  });
  const removed = await t.send(`/api/members/${sam.memberId}`, {
    method: "DELETE",
    cookie: alex.cookie,
  });
  expect(removed.status).toBe(204);

  const payload = (await (await activityOf(t, alex.cookie, task.id)).json()) as TaskActivityPayload;

  expect(payload.entries.map((entry) => entry.completedBy)).toEqual([
    { id: sam.memberId, name: "Sam", tint: 2, avatar: null, removed: true },
  ]);
});

test("l'activité exige une session et une tâche connue", async () => {
  const { t, alex } = await household();
  const task = addTestTask(t, alex.id);
  expect((await activityOf(t, undefined, task.id)).status).toBe(401);
  expect((await activityOf(t, alex.cookie, crypto.randomUUID())).status).toBe(404);
});

test("supprimer une tâche la retire de GET /api/tasks, et la restaurer la rend avec son activité", async () => {
  const { t, alex, sam } = await household();
  const kept = addTestTask(t, alex.id, { title: "Poubelle jaune", emoji: "🗑️" });
  const task = addTestTask(t, alex.id, { title: "Lessive", emoji: "🧺" });
  addTestCompletion(t, task.id, sam.memberId, {
    id: "help",
    at: Temporal.Instant.from("2026-11-20T09:00:00Z"),
  });

  // Tout membre actif peut supprimer (vague 2), pas seulement l'admin ou l'owner.
  const deleted = await remove(t, sam.cookie, task.id);
  expect(deleted.status).toBe(200);
  expect(await deleted.json()).toEqual({
    task: { id: task.id, deletedAt: "2026-11-24T08:00:00Z" },
  });
  expect((await tasksOf(t, alex.cookie)).tasks.map((view) => view.id)).toEqual([kept.id]);
  expect((await activityOf(t, alex.cookie, task.id)).status).toBe(404);
  // Une tâche supprimée ne se valide plus.
  const completeDeleted = await t.send(`/api/tasks/${task.id}/complete`, {
    method: "POST",
    cookie: alex.cookie,
    json: { id: crypto.randomUUID() },
  });
  expect(completeDeleted.status).toBe(404);

  const restored = await restore(t, alex.cookie, task.id);
  expect(restored.status).toBe(200);
  expect(await restored.json()).toEqual({ task: { id: task.id, deletedAt: null } });
  const payload = await tasksOf(t, alex.cookie);
  expect(payload.tasks.map((view) => view.id).toSorted()).toEqual([kept.id, task.id].toSorted());
  expect(payload.tasks.find((view) => view.id === task.id)?.lastCompletion?.id).toBe("help");
  const activity = (await (
    await activityOf(t, alex.cookie, task.id)
  ).json()) as TaskActivityPayload;
  expect(activity.entries.map((entry) => entry.id)).toEqual(["help"]);
});

test("supprimer et restaurer sont idempotents", async () => {
  const { t, alex } = await household();
  const task = addTestTask(t, alex.id);

  expect((await restore(t, alex.cookie, task.id)).status).toBe(200);
  expect((await remove(t, alex.cookie, task.id)).status).toBe(200);
  t.advance({ minutes: 5 });
  const again = await remove(t, alex.cookie, task.id);
  expect(again.status).toBe(200);
  // La première suppression fait foi : l'instant n'est pas réécrit.
  expect(await again.json()).toEqual({ task: { id: task.id, deletedAt: "2026-11-24T08:00:00Z" } });
  expect((await restore(t, alex.cookie, task.id)).status).toBe(200);
  const twice = await restore(t, alex.cookie, task.id);
  expect(await twice.json()).toEqual({ task: { id: task.id, deletedAt: null } });
});

test("supprimer ou restaurer exige une session et une tâche connue", async () => {
  const { t, alex } = await household();
  const task = addTestTask(t, alex.id);
  expect((await remove(t, undefined, task.id)).status).toBe(401);
  expect((await restore(t, undefined, task.id)).status).toBe(401);
  expect((await remove(t, alex.cookie, crypto.randomUUID())).status).toBe(404);
  expect((await restore(t, alex.cookie, crypto.randomUUID())).status).toBe(404);
  expect((await tasksOf(t, alex.cookie)).tasks.map((view) => view.id)).toEqual([task.id]);
});

test("GET /api/tasks expose les ponctuelles terminées avec leur validation", async () => {
  const { t, alex } = await household();
  const parcel = addTestTask(t, alex.id, {
    kind: "once",
    title: "Récupérer le colis",
    emoji: "📦",
    schedule: undefined,
    dueDate: Temporal.PlainDate.from("2026-11-23"),
  });
  addTestCompletion(t, parcel.id, alex.id, {
    id: "parcel",
    at: Temporal.Instant.from("2026-11-23T10:00:00Z"),
  });

  const view = (await tasksOf(t, alex.cookie)).tasks.find((task) => task.id === parcel.id);

  expect(view?.kind).toBe("once");
  expect(view?.lastCompletion?.id).toBe("parcel");
  expect(view?.state.section).toBe("hidden");
});
