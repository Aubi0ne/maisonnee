import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import * as schema from "./schema";

const MIGRATIONS_FOLDER = new URL("../../../drizzle", import.meta.url).pathname;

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
  sqlite.run("PRAGMA journal_mode = WAL");
  sqlite.run("PRAGMA foreign_keys = ON");
  sqlite.run("PRAGMA busy_timeout = 5000");
  const db = createDb(sqlite);
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return { db, sqlite };
}
