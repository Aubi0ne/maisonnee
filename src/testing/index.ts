/**
 * Fabriques de test (ADR 0009, 0012) : l'application complète sur une vraie base SQLite temporaire
 * migrée et une horloge fixe. Importable seulement depuis un dossier `tests/` (règle de seam). Un
 * état impossible à créer par l'interface s'obtient en étendant ce module, jamais en écrivant SQL.
 */
import { onTestFinished } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Clock } from "../modules/clock";
import { openStorage, type OpenedStorage } from "../modules/storage/server";
import { createApp } from "../server/app";

export const TEST_NOW = Temporal.Instant.from("2026-11-24T08:00:00Z");

export type TestApp = {
  readonly app: ReturnType<typeof createApp>;
  readonly storage: OpenedStorage;
  readonly clock: Clock;
};

/** À appeler dans un test : la base temporaire est fermée et supprimée quand le test se termine. */
export function createTestApp({
  now = TEST_NOW,
}: { readonly now?: Temporal.Instant } = {}): TestApp {
  const dir = mkdtempSync(join(tmpdir(), "maisonnee-test-"));
  const storage = openStorage(join(dir, "test.db"));
  const clock: Clock = () => now;
  onTestFinished(() => {
    storage.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { app: createApp({ storage, clock }), storage, clock };
}
