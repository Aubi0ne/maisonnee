// Seed démo : base SQLite temporaire, migrée par le serveur puis (instance `demo`) remplie par les
// seeders de `content.ts`. Outil de dev/test : jamais importé par `src/server` ni `src/web` (lint),
// absent de l'image Docker, et refuse de tourner si NODE_ENV=production.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock, type Clock } from "../../src/modules/clock";
import { issueRecoveryLinkByName } from "../../src/modules/recovery/server";
import { openStorage, type Storage } from "../../src/modules/storage/server";
import { demoContent, taskFormContent } from "./content";

export { DEMO_FROZEN_NOW } from "./frozenNow";

/**
 * `demo` : migrée et seedée avec les tâches de la maquette ; `empty` : seulement migrée ;
 * `tasks` : foyer et membres du demo sans tâche, pour les parcours qui créent et modifient des
 * tâches sans perturber les listes d'Aujourd'hui.
 */
export type Instance = "demo" | "empty" | "tasks";

export type SeedContext = {
  storage: Storage;
  clock: Clock;
  /** Ce que les seeders précédents ont rendu (ex. `adminId` du foyer créé par le premier). */
  seeded: SeedOutput;
};

/** Ce qu'un seeder rend observable au script appelant. */
export type SeedOutput = {
  /** Jeton de session (cookie `__Host-session`) du membre de démo Alex. */
  sessionToken?: string;
  /** Identifiant d'Alex, admin du foyer de démo : les seeders suivants agissent en son nom. */
  adminId?: string;
  /** Identifiant de Sam, membre du foyer de démo : les tâches de la démo lui en donnent. */
  samId?: string;
  /** Jeton en clair de l'invitation en attente « Pour Camille » (page `/rejoindre#<jeton>`). */
  invitationToken?: string;
};

/** Ajoute du contenu de démo en appelant les fonctions du serveur. */
export type Seeder = (ctx: SeedContext) => SeedOutput | void | Promise<SeedOutput | void>;

export type TempDatabase = {
  path: string;
  /** Jeton de session d'Alex (instances seedées `demo` et `tasks`). */
  sessionToken?: string | undefined;
  /** Jeton de l'invitation « Pour Camille » (instance `demo` seulement). */
  invitationToken?: string | undefined;
  /** Jeton du lien de récupération demandé par `recoveryLinkFor` (instance `demo` seulement). */
  recoveryToken?: string | undefined;
  /** Supprime la base et son dossier temporaire ; idempotent. */
  cleanup: () => void;
};

export type CreateTempDatabaseOptions = {
  instance: Instance;
  env?: Record<string, string | undefined>;
  clock?: Clock;
  /** Contenu de l'instance `demo` ; par défaut `demoContent`. */
  seeders?: readonly Seeder[];
  /**
   * Nom d'un membre de l'instance `demo` dont on génère un lien de récupération, après le contenu
   * de base (qui reste inchangé) : pour la capture de `/recuperation`.
   */
  recoveryLinkFor?: string;
};

const defaultSeeders = (instance: Instance): readonly Seeder[] =>
  instance === "tasks" ? taskFormContent : demoContent;

/** Remplit la base avec les seeders de l'instance ; rend le jeton du lien de récupération éventuel. */
async function seedContent(
  context: SeedContext,
  instance: Instance,
  seeders: readonly Seeder[],
  recoveryLinkFor: string | undefined,
): Promise<string | undefined> {
  if (instance === "empty") return undefined;
  for (const seed of seeders) {
    const output = await seed(context);
    Object.assign(context.seeded, output);
  }
  if (recoveryLinkFor === undefined) return undefined;
  const issued = issueRecoveryLinkByName(context.storage, context.clock, recoveryLinkFor);
  if (!issued.ok) throw new Error(`Aucun membre « ${recoveryLinkFor} » dans la démo.`);
  return issued.token;
}

export async function createTempDatabase(
  options: CreateTempDatabaseOptions,
): Promise<TempDatabase> {
  const { instance, recoveryLinkFor } = options;
  const env = options.env ?? process.env;
  const clock = options.clock ?? systemClock;
  const seeders = options.seeders ?? defaultSeeders(instance);
  if (env["NODE_ENV"] === "production") {
    throw new Error("Le seed démo refuse de tourner en production (NODE_ENV=production).");
  }

  const dir = mkdtempSync(join(tmpdir(), `maisonnee-${instance}-`));
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  const path = join(dir, "maisonnee.db");
  const seeded: SeedOutput = {};
  let recoveryToken: string | undefined;
  try {
    const storage = openStorage(path);
    try {
      recoveryToken = await seedContent(
        { storage, clock, seeded },
        instance,
        seeders,
        recoveryLinkFor,
      );
    } finally {
      storage.close(true);
    }
  } catch (error) {
    cleanup();
    throw error;
  }
  return {
    path,
    cleanup,
    sessionToken: seeded.sessionToken,
    invitationToken: seeded.invitationToken,
    recoveryToken,
  };
}
