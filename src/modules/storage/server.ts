/**
 * Stockage de Maisonnée (ADR 0003, 0013) : des opérations métier, jamais de SQL hors de ce module.
 * Chaque contexte y ajoute une section (`lib/server/sections/<contexte>.ts`) ; `Storage` est
 * leur intersection. Seul ce module importe `bun:sqlite` et `drizzle-orm` (règle de seam).
 */
import { openDatabase } from "./lib/server/database";
import { healthSection, type HealthSection } from "./lib/server/sections/health";

export type { HealthSection } from "./lib/server/sections/health";

export type Storage = HealthSection;

export type OpenedStorage = Storage & {
  /** Ferme la base : toute opération ultérieure échoue. */
  readonly close: () => void;
};

/** Ouvre la base SQLite, applique pragmas et migrations versionnées, et renvoie le stockage. */
export function openStorage(path: string): OpenedStorage {
  const { db, sqlite } = openDatabase(path);
  return {
    ...healthSection(db),
    close: () => sqlite.close(),
  };
}
