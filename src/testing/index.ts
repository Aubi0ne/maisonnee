/**
 * Fabriques de test (ADR 0009, 0012) : l'application complète sur une vraie base SQLite temporaire
 * migrée et une horloge qu'un test avance. Importable seulement depuis un dossier `tests/` (règle
 * de seam). Un état impossible à créer par l'interface s'obtient en étendant ce module, jamais en
 * écrivant SQL.
 */
import { onTestFinished } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSession } from "../modules/auth/server";
import type { Clock } from "../modules/clock";
import type { Tint } from "../modules/household";
import { openStorage, type OpenedStorage } from "../modules/storage/server";
import type { Task } from "../modules/tasks";
import {
  createTask,
  recordCompletion,
  type CreateTaskInput,
  type CreateTaskResult,
} from "../modules/tasks/server";
import { createApp } from "../server/app";
import { createSoftwareAuthenticator, type SoftwareAuthenticator } from "./authenticator";

export { type SoftwareAuthenticator } from "./authenticator";

export const TEST_NOW = Temporal.Instant.from("2026-11-24T08:00:00Z");
export const TEST_RP_ID = "localhost";
export const TEST_ORIGIN = "http://localhost:3000";

export type SendOptions = {
  readonly method?: "GET" | "POST" | "PATCH" | "DELETE";
  readonly json?: unknown;
  /** Valeur de l'en-tête `Cookie` (ex. `__Host-session=…`). */
  readonly cookie?: string | undefined;
  /** En-tête `Origin` ; celui de l'app par défaut, `null` pour l'omettre. */
  readonly origin?: string | null;
  readonly userAgent?: string;
};

export type TestApp = {
  readonly app: ReturnType<typeof createApp>;
  readonly storage: OpenedStorage;
  readonly clock: Clock;
  /** Avance l'horloge injectée. */
  readonly advance: (duration: Temporal.DurationLike) => void;
  /** Appelle l'API comme un navigateur de l'app (origine par défaut `TEST_ORIGIN`). */
  readonly send: (path: string, options?: SendOptions) => Promise<Response>;
  /** Un nouvel appareil (clé et passkey propres), sans rien enregistrer côté serveur. */
  readonly newAuthenticator: () => Promise<SoftwareAuthenticator>;
};

/** À appeler dans un test : la base temporaire est fermée et supprimée quand le test se termine. */
export function createTestApp({
  now = TEST_NOW,
  webRoot,
  frozenClock,
}: {
  readonly now?: Temporal.Instant;
  /** Dossier de la PWA buildée à servir hors `/api` (comme en production). */
  readonly webRoot?: string;
  /** Expose `frozenClock: true` sur `/api/health` (ADR 0016). */
  readonly frozenClock?: boolean | undefined;
} = {}): TestApp {
  const dir = mkdtempSync(join(tmpdir(), "maisonnee-test-"));
  const storage = openStorage(join(dir, "test.db"));
  let current = now;
  const clock: Clock = () => current;
  onTestFinished(() => {
    storage.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const app = createApp({
    storage,
    clock,
    rpId: TEST_RP_ID,
    origin: TEST_ORIGIN,
    webRoot,
    frozenClock,
  });

  return {
    app,
    storage,
    clock,
    advance: (duration) => {
      current = current.add(duration);
    },
    send: async (
      path,
      { method = "GET", json, cookie, origin = TEST_ORIGIN, userAgent }: SendOptions = {},
    ) => {
      const headers = new Headers();
      if (json !== undefined) headers.set("content-type", "application/json");
      if (cookie) headers.set("cookie", cookie);
      if (origin !== null) headers.set("origin", origin);
      if (userAgent) headers.set("user-agent", userAgent);
      return app.request(path, {
        method,
        headers,
        ...(json === undefined ? {} : { body: JSON.stringify(json) }),
      });
    },
    newAuthenticator: () => createSoftwareAuthenticator({ rpId: TEST_RP_ID, origin: TEST_ORIGIN }),
  };
}

/** La paire `nom=valeur` du cookie de session posé par une réponse, prête pour l'en-tête `Cookie`. */
export function sessionCookieOf(res: Response): string | undefined {
  const line = res.headers.getSetCookie().find((cookie) => cookie.startsWith("__Host-session="));
  const pair = line?.split(";")[0];
  return pair && !pair.endsWith("=") ? pair : undefined;
}

export const MARTIN = {
  householdName: "La maison des Martin",
  memberName: "Alex",
  timeZone: "Europe/Paris",
} as const;

export type SignUpOptions = {
  readonly input?: { householdName: string; memberName: string; timeZone: string };
  readonly userAgent?: string;
};

/** Le parcours complet de création de foyer : options, passkey, vérification. */
export async function signUp(
  t: TestApp,
  authenticator: SoftwareAuthenticator,
  { input = MARTIN, userAgent }: SignUpOptions = {},
): Promise<Response> {
  const optionsRes = await t.send("/api/household/register/options", {
    method: "POST",
    json: input,
  });
  if (optionsRes.status !== 200) return optionsRes;
  const { challengeId, options } = (await optionsRes.json()) as {
    challengeId: string;
    options: Parameters<SoftwareAuthenticator["register"]>[0];
  };
  const response = await authenticator.register(options);
  return t.send("/api/household/register/verify", {
    method: "POST",
    json: { challengeId, response },
    ...(userAgent ? { userAgent } : {}),
  });
}

/** Connexion sans identifiant avec la passkey de cet appareil. */
export async function signIn(t: TestApp, authenticator: SoftwareAuthenticator): Promise<Response> {
  const optionsRes = await t.send("/api/auth/login/options", { method: "POST", json: {} });
  const { challengeId, options } = (await optionsRes.json()) as {
    challengeId: string;
    options: Parameters<SoftwareAuthenticator["authenticate"]>[0];
  };
  const response = await authenticator.authenticate(options);
  return t.send("/api/auth/login/verify", { method: "POST", json: { challengeId, response } });
}

export type AddedMember = {
  readonly memberId: string;
  /** Passkey du membre (une clé factice : il ne se connecte pas par WebAuthn dans ces tests). */
  readonly passkeyId: string;
  /** Valeur de l'en-tête `Cookie` d'une session ouverte pour lui. */
  readonly cookie: string;
};

/**
 * Ajoute un membre au foyer de `existingMemberId`, avec une passkey et une session, sans passer par
 * une invitation (`joinAsMember` fait le parcours complet) : pour les tests qui ne portent pas dessus.
 */
export function addMember(
  t: TestApp,
  existingMemberId: string,
  { name, tint }: { readonly name: string; readonly tint: Tint },
): AddedMember {
  const existing = t.storage.findMember(existingMemberId);
  if (!existing) throw new Error(`Membre introuvable : ${existingMemberId}`);
  const memberId = crypto.randomUUID();
  const passkeyId = `passkey-${name.toLowerCase()}`;
  t.storage.addMember({
    id: memberId,
    householdId: existing.household.id,
    name,
    role: "member",
    tint,
    passkey: {
      id: passkeyId,
      publicKey: crypto.getRandomValues(new Uint8Array(65)),
      counter: 0,
      transports: ["internal"],
      deviceName: "Appareil",
    },
    now: t.clock(),
  });
  const token = createSession(t.storage, t.clock, memberId);
  return { memberId, passkeyId, cookie: `__Host-session=${token}` };
}

/**
 * Une tâche créée par le service du module (le formulaire n'existe pas encore) : les tests d'API
 * n'écrivent jamais en SQL et passent par une entrée publique.
 */
export function addTestTask(
  t: TestApp,
  ownerId: string,
  overrides: Partial<CreateTaskInput> = {},
): Task {
  const input: CreateTaskInput = {
    ownerId,
    title: "Lessive",
    emoji: "🧺",
    kind: "recurring",
    schedule: { kind: "weekdays", weekdays: [2] },
    scheduleEffectiveFrom: undefined,
    maxDelayDays: undefined,
    dueDate: undefined,
    trigger: "auto",
    weights: { execution: 2, thinking: 2 },
    ...overrides,
  };
  const created: CreateTaskResult = createTask(t.storage, t.clock, input);
  if (!created.ok) throw new Error(`Création de tâche impossible : ${created.reason}`);
  return created.task;
}

/** Une validation posée à un instant choisi (pour l'historique), au nom d'un membre. */
export function addTestCompletion(
  t: TestApp,
  taskId: string,
  memberId: string,
  { id = crypto.randomUUID(), at = t.clock() }: { id?: string; at?: Temporal.Instant } = {},
) {
  const recorded = recordCompletion(t.storage, taskId, memberId, { id, completedAt: at });
  if (!recorded.ok) throw new Error(`Validation impossible : ${recorded.reason}`);
  return recorded;
}

/** Le foyer des Martin créé par Alex (admin) : son cookie de session et son appareil. */
export async function signUpAdmin(t: TestApp) {
  const authenticator = await t.newAuthenticator();
  const res = await signUp(t, authenticator);
  const cookie = sessionCookieOf(res);
  if (res.status !== 201 || !cookie)
    throw new Error(`Création du foyer impossible : ${res.status}`);
  return { authenticator, cookie };
}

/** Crée une invitation en tant que `cookie` ; la réponse porte le jeton en clair (`token`). */
export function createInvitation(t: TestApp, cookie: string | undefined, label?: string) {
  return t.send("/api/invitations", {
    method: "POST",
    cookie,
    json: label === undefined ? {} : { label },
  });
}

/** Crée une invitation (admin) et rend son jeton en clair et son identifiant. */
export async function inviteToken(t: TestApp, cookie: string, label?: string) {
  const res = await createInvitation(t, cookie, label);
  if (res.status !== 201) throw new Error(`Invitation impossible : ${res.status}`);
  const body = (await res.json()) as { token: string; invitation: { id: string } };
  return { token: body.token, id: body.invitation.id };
}

export type JoinOptions = {
  readonly token: string;
  readonly name: string;
  readonly emoji?: string;
};

/** Le parcours complet pour rejoindre le foyer : options, passkey, vérification. */
export async function joinWithPasskey(
  t: TestApp,
  authenticator: SoftwareAuthenticator,
  input: JoinOptions,
): Promise<Response> {
  const optionsRes = await t.send("/api/join/register/options", { method: "POST", json: input });
  if (optionsRes.status !== 200) return optionsRes;
  const { challengeId, options } = (await optionsRes.json()) as {
    challengeId: string;
    options: Parameters<SoftwareAuthenticator["register"]>[0];
  };
  const response = await authenticator.register(options);
  return t.send("/api/join/register/verify", {
    method: "POST",
    json: { challengeId, response },
  });
}

/** Un nouveau membre qui rejoint avec `token` : son cookie de session et son appareil. */
export async function joinAsMember(t: TestApp, input: JoinOptions) {
  const authenticator = await t.newAuthenticator();
  const res = await joinWithPasskey(t, authenticator, input);
  const cookie = sessionCookieOf(res);
  if (res.status !== 201 || !cookie) throw new Error(`Adhésion impossible : ${res.status}`);
  return { authenticator, cookie };
}
