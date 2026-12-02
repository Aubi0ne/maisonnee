import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { resolve } from "node:path";
import * as schema from "./schema";

// Relatif au dossier de travail (racine du repo, `/app` dans l'image), sources comme bundle.
const MIGRATIONS_FOLDER = resolve("drizzle");

export type Db = ReturnType<typeof createDb>;

function createDb(sqlite: Database) {
  return drizzle({ client: sqlite, schema });
}

/**
 * Ouvre la base SQLite (ADR 0003) avec les pragmas exigés puis applique les migrations versionnées
 * de `drizzle/`. `sqlite` est exposé pour pouvoir fermer la base proprement.
 */
export function openDatabase(path: string): { db: Db; sqlite: Database } {
  const sqlite = new Database(path, { create: true, strict: true });
  // Le délai d'attente doit précéder WAL : le passage en WAL prend un verrou exclusif et échoue
  // aussitôt en SQLITE_BUSY quand une autre instance ouvre la même base au même instant.
  sqlite.run("PRAGMA busy_timeout = 5000");
  sqlite.run("PRAGMA journal_mode = WAL");
  sqlite.run("PRAGMA foreign_keys = ON");
  const db = createDb(sqlite);
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return { db, sqlite };
}
