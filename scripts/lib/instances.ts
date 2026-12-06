// Un serveur par instance demandée : base SQLite temporaire seedée, port libre, et les jetons que
// le seed a produits (`sessionToken`, `invitationToken`, `recoveryToken`). Partagé par
// `bun run e2e` (scripts/with-server.ts) et `bun run shots` (scripts/shots.ts) pour que les deux
// voient exactement les mêmes instances.
import { fixedClock } from "../../src/modules/clock";
import { createTempDatabase, DEMO_FROZEN_NOW, type Instance } from "../seed";
import { createCleanup } from "./cleanup";
import { startServer } from "./server";

export type InstanceHandle = {
  baseUrl: string;
  /** Cookie `__Host-session` d'Alex (instances seedées `demo` et `tasks`). */
  sessionToken?: string | undefined;
  /** Jeton en clair de l'invitation « Pour Camille » (instance `demo`). */
  invitationToken?: string | undefined;
  /** Jeton en clair du lien de récupération de Sam (instance `demo`). */
  recoveryToken?: string | undefined;
};

export type RunningInstances = {
  byName: Partial<Record<Instance, InstanceHandle>>;
  /** Arrête les serveurs et supprime les bases ; idempotent. */
  stop: () => Promise<void>;
};

/**
 * Démarre une instance par nom (une seule fois chacune) et rend leurs URLs et jetons. Le lien de
 * récupération de Sam est généré pour la démo sans changer son contenu de base, comme le faisait
 * `scripts/shots.ts`.
 */
export async function startInstances(instances: readonly Instance[]): Promise<RunningInstances> {
  const cleanup = createCleanup();
  const clock = fixedClock(Temporal.Instant.from(DEMO_FROZEN_NOW));
  const byName: Partial<Record<Instance, InstanceHandle>> = {};
  try {
    for (const instance of new Set(instances)) {
      const database = await createTempDatabase({
        instance,
        clock,
        ...(instance === "demo" ? { recoveryLinkFor: "Sam" } : {}),
      });
      cleanup.add(database.cleanup);
      const server = await startServer(database.path, { frozenNow: DEMO_FROZEN_NOW });
      cleanup.add(server.stop);
      byName[instance] = {
        baseUrl: server.baseUrl,
        sessionToken: database.sessionToken,
        invitationToken: database.invitationToken,
        recoveryToken: database.recoveryToken,
      };
    }
  } catch (error) {
    await cleanup.run();
    throw error;
  }
  return { byName, stop: cleanup.run };
}
