// Seed démo : base SQLite temporaire, migrée par le serveur puis (instance `demo`) remplie par les
// seeders de `content.ts`. Outil de dev/test : jamais importé par `src/server` ni `src/web` (lint),
// absent de l'image Docker, et refuse de tourner si NODE_ENV=production.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock, type Clock } from "../../src/modules/clock";
import { openStorage, type Storage } from "../../src/modules/storage/server";
import { demoContent } from "./content";

/** `demo` : migrée et seedée ; `empty` : seulement migrée. */
export type Instance = "demo" | "empty";

export type SeedContext = { storage: Storage; clock: Clock };

/** Ajoute du contenu de démo en appelant les fonctions du serveur. */
export type Seeder = (ctx: SeedContext) => void | Promise<void>;

export type TempDatabase = {
  path: string;
  /** Supprime la base et son dossier temporaire ; idempotent. */
  cleanup: () => void;
};

export type CreateTempDatabaseOptions = {
  instance: Instance;
  env?: Record<string, string | undefined>;
  clock?: Clock;
  /** Contenu de l'instance `demo` ; par défaut `demoContent`. */
  seeders?: readonly Seeder[];
};

export async function createTempDatabase({
  instance,
  env = process.env,
  clock = systemClock,
  seeders = demoContent,
}: CreateTempDatabaseOptions): Promise<TempDatabase> {
  if (env["NODE_ENV"] === "production") {
    throw new Error("Le seed démo refuse de tourner en production (NODE_ENV=production).");
  }

  const dir = mkdtempSync(join(tmpdir(), `maisonnee-${instance}-`));
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  const path = join(dir, "maisonnee.db");
  try {
    const storage = openStorage(path);
    try {
      if (instance === "demo") {
        for (const seed of seeders) await seed({ storage, clock });
      }
    } finally {
      storage.close();
    }
  } catch (error) {
    cleanup();
    throw error;
  }
  return { path, cleanup };
}
