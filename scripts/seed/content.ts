// Contenu de l'instance `demo`, ajouté via les opérations du stockage et des modules (jamais de SQL).
// Point d'extension : chaque ticket ajoute ici son seeder. Ils s'exécutent dans l'ordre du tableau
// et lisent ce que les précédents ont rendu (`seeded`).
import { createSession } from "../../src/modules/auth/server";
import { createHousehold } from "../../src/modules/household/server";
import { createInvitation, joinHousehold } from "../../src/modules/invitation/server";
import {
  createTask,
  recordCompletion,
  recordStepCheck,
  type CreateTaskInput,
} from "../../src/modules/tasks/server";
import type { Task } from "../../src/modules/tasks";
import type { Seeder } from "./index";

/**
 * Le foyer « La maison des Martin » (Europe/Paris) et son admin Alex 🦊, avec une session pour Alex
 * et une passkey (clé factice : la démo ne se connecte pas par WebAuthn, mais le profil la liste).
 */
const martinHousehold: Seeder = ({ storage, clock }) => {
  const created = createHousehold(
    storage,
    clock,
    {
      householdName: "La maison des Martin",
      memberName: "Alex",
      timeZone: "Europe/Paris",
    },
    {
      avatar: "🦊",
      passkey: {
        // Un identifiant base64url valide : le navigateur décode ceux qu'on exclut à l'ajout.
        id: Buffer.from("demo-passkey-alex").toString("base64url"),
        publicKey: crypto.getRandomValues(new Uint8Array(65)),
        counter: 0,
        transports: ["internal"],
        deviceName: "Mac · Safari",
      },
    },
  );
  if (!created.ok) throw new Error(`Seed du foyer impossible : ${created.reason}`);
  return {
    sessionToken: createSession(storage, clock, created.memberId),
    adminId: created.memberId,
  };
};

/** L'admin du foyer de démo, tel que le serveur le voit (rôle, foyer) pour agir en son nom. */
function adminOf({ storage }: Parameters<Seeder>[0], adminId: string | undefined) {
  const found = adminId ? storage.findMember(adminId) : undefined;
  if (!found) throw new Error("Seed impossible : le foyer d'Alex n'a pas été créé avant.");
  return found.member;
}

/** Sam 🐼 (membre, teinte 2) : il rejoint par une invitation, comme dans l'app. */
const sam: Seeder = (context) => {
  const { storage, clock, seeded } = context;
  const invitation = createInvitation(storage, clock, adminOf(context, seeded.adminId), {
    label: "Sam",
  });
  if (!invitation.ok)
    throw new Error(`Seed de l'invitation de Sam impossible : ${invitation.reason}`);
  const joined = joinHousehold(storage, clock, {
    token: invitation.token,
    name: "Sam",
    emoji: "🐼",
  });
  if (!joined.ok) throw new Error(`Seed de Sam impossible : ${joined.reason}`);
  return { samId: joined.memberId };
};

/**
 * Les tâches des maquettes d'Aujourd'hui, à l'instant figé du mardi 24 novembre 2026 18:30
 * (Europe/Paris). Alex porte les siennes, Sam une ponctuelle due aujourd'hui et une terminée la
 * veille (filtre Foyer et onglet Tâches).
 */
const demoDay = (value: string) => Temporal.PlainDate.from(value);

const tasks: Seeder = (context) => {
  const { storage, clock, seeded } = context;
  const alexId = seeded.adminId;
  const samId = seeded.samId;
  if (!alexId || !samId) throw new Error("Seed des tâches impossible : membres manquants.");

  let sequence = 0;
  const create = (input: CreateTaskInput): Task => {
    // Le seed tourne à horloge figée : ce décalage garde l'ordre de la maquette dans les listes.
    const createdAt = clock().add({ seconds: sequence });
    sequence += 1;
    const created = createTask(storage, clock, { ...input, createdAt });
    if (!created.ok) throw new Error(`Seed de tâche impossible : ${created.reason}`);
    return created.task;
  };
  const complete = (task: Task, memberId: string, at: string) => {
    const recorded = recordCompletion(storage, task.id, memberId, {
      id: crypto.randomUUID(),
      completedAt: Temporal.Instant.from(at),
    });
    if (!recorded.ok) throw new Error(`Seed de validation impossible : ${recorded.reason}`);
  };
  const checkStep = (task: Task, memberId: string, position: number, at: string) => {
    const step = task.steps?.[position - 1];
    if (!step) throw new Error(`Seed de coche impossible : étape ${position} absente.`);
    const recorded = recordStepCheck(storage, task.id, memberId, {
      id: crypto.randomUUID(),
      stepId: step.id,
      at: Temporal.Instant.from(at),
    });
    if (!recorded.ok) throw new Error(`Seed de coche impossible : ${recorded.reason}`);
  };
  const routine = (input: Omit<CreateTaskInput, "kind">) => create({ ...input, kind: "recurring" });
  const once = (input: Omit<CreateTaskInput, "kind">) => create({ ...input, kind: "once" });

  routine({
    ownerId: alexId,
    title: "Poubelle jaune",
    emoji: "🗑️",
    schedule: { kind: "weekdays", weekdays: [4] },
    startDate: demoDay("2026-11-05"),
    scheduleEffectiveFrom: demoDay("2026-11-05"),
    trigger: "manual",
    weights: { execution: 2, thinking: 2 },
  });
  const laundry = routine({
    ownerId: alexId,
    title: "Lessive",
    emoji: "🧺",
    schedule: { kind: "weekdays", weekdays: [2, 5] },
    startDate: demoDay("2026-11-24"),
    scheduleEffectiveFrom: demoDay("2026-11-24"),
    trigger: "auto",
    weights: { execution: 2, thinking: 2 },
    steps: [
      { label: "Corbeille → machine", ownerId: samId, delayMinutes: 0 },
      { label: "Étendre", ownerId: alexId, delayMinutes: 120 },
      { label: "Ranger", ownerId: alexId, delayMinutes: 1440 },
    ],
  });
  // 14:30 à Paris : « Étendre » est en retard depuis 16:30 (2 h) à l'instant figé de 18:30.
  checkStep(laundry, samId, 1, "2026-11-24T13:30:00Z");
  routine({
    ownerId: alexId,
    title: "Promenade du chien",
    emoji: "🐕",
    schedule: { kind: "weekdays", weekdays: [1, 2, 3, 4, 5, 6, 7] },
    startDate: demoDay("2026-11-24"),
    scheduleEffectiveFrom: demoDay("2026-11-24"),
    trigger: "manual",
    weights: { execution: 2, thinking: 3 },
  });
  const roomba = routine({
    ownerId: alexId,
    title: "Lancer le Roomba",
    emoji: "🧹",
    notes: "Ramasser les câbles du salon avant de le lancer.",
    maxDelayDays: 3,
    startDate: demoDay("2026-11-01"),
    scheduleEffectiveFrom: demoDay("2026-11-01"),
    trigger: "auto",
    weights: { execution: 2, thinking: 1 },
  });
  complete(roomba, alexId, "2026-11-21T08:00:00Z");

  const dishes = once({
    ownerId: alexId,
    title: "Vaisselle du midi",
    emoji: "🍽️",
    dueDate: demoDay("2026-11-24"),
    trigger: "auto",
    weights: { execution: 1, thinking: 1 },
  });
  complete(dishes, alexId, "2026-11-24T12:20:00Z");

  const stove = once({
    ownerId: alexId,
    title: "Recharger le poêle",
    emoji: "🔥",
    dueDate: demoDay("2026-11-24"),
    trigger: "manual",
    weights: { execution: 2, thinking: 2 },
  });
  complete(stove, samId, "2026-11-24T14:10:00Z");

  const groceries = routine({
    ownerId: alexId,
    title: "Courses (Jow)",
    emoji: "🛒",
    schedule: { kind: "weekdays", weekdays: [3] },
    startDate: demoDay("2026-11-18"),
    scheduleEffectiveFrom: demoDay("2026-11-18"),
    trigger: "manual",
    weights: { execution: 2, thinking: 3 },
  });
  complete(groceries, alexId, "2026-11-18T10:00:00Z");

  once({
    ownerId: samId,
    title: "Réparer le vélo",
    emoji: "🚲",
    dueDate: demoDay("2026-11-24"),
    trigger: "manual",
    weights: { execution: 3, thinking: 2 },
  });

  const parcel = once({
    ownerId: samId,
    title: "Récupérer le colis",
    emoji: "📦",
    dueDate: demoDay("2026-11-23"),
    trigger: "manual",
    weights: { execution: 1, thinking: 1 },
  });
  complete(parcel, samId, "2026-11-23T10:00:00Z");
};

/** Une invitation en attente « Pour Camille » ; son jeton en clair sert aux captures. */
const camilleInvitation: Seeder = (context) => {
  const { storage, clock, seeded } = context;
  const invitation = createInvitation(storage, clock, adminOf(context, seeded.adminId), {
    label: "Camille",
  });
  if (!invitation.ok) {
    throw new Error(`Seed de l'invitation de Camille impossible : ${invitation.reason}`);
  }
  return { invitationToken: invitation.token };
};

export const demoContent: readonly Seeder[] = [martinHousehold, sam, tasks, camilleInvitation];

/**
 * L'instance `tasks` : le même foyer et ses membres, sans les tâches de la maquette. Les parcours
 * E2E qui créent et modifient des tâches y travaillent sans changer le contenu observé par les
 * captures et les tests d'Aujourd'hui.
 */
export const taskFormContent: readonly Seeder[] = [martinHousehold, sam];
