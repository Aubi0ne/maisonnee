/**
 * Liens de récupération côté serveur (ADR 0004, 0011) : un admin en génère un pour un autre membre
 * qui a perdu ses appareils, et la commande opérateur (`scripts/recovery.ts`) en génère un quand
 * plus aucun admin n'a accès.
 *
 * - Le jeton (32 octets aléatoires, base64url) n'existe en clair qu'à la génération ; seul son
 *   SHA-256 est stocké. Un nouveau lien remplace le précédent ; usage unique, valable 24 h.
 * - Récupérer : `POST /recovery/preview` (le nom du membre), puis `/recovery/register/options` et
 *   `/verify` (cérémonie WebAuthn : la nouvelle passkey s'ajoute aux anciennes, une session
 *   s'ouvre, le lien est consommé). Le jeton voyage dans le corps des requêtes, jamais dans une URL.
 */
import { Hono } from "hono";
import {
  beginRegistration,
  createSession,
  currentMember,
  finishRegistration,
  jsonBody,
  RegistrationVerifyBody,
  requireMe,
  setSessionCookie,
  sha256Hex,
  type AuthDeps,
} from "../auth/server";
import type { Clock } from "../clock";
import type { Storage } from "../storage/server";
import {
  recoveryExpiresAt,
  RecoveryTokenInput,
  type RecoveryFailure,
  type RecoveryPreview,
} from "./index";

const newToken = () =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");

export type IssueRecoveryLinkResult =
  | {
      readonly ok: true;
      /** Le jeton en clair : à montrer une seule fois, il n'est pas stocké. */
      readonly token: string;
      readonly expiresAt: Temporal.Instant;
    }
  | { readonly ok: false; readonly reason: "not_found" | "forbidden" };

/**
 * Génère le lien de récupération de ce membre actif, qui remplace le précédent. `requestedBy` : l'admin
 * qui le demande (les règles du domaine sont revérifiées en transaction) ; absent pour la commande
 * opérateur.
 */
export function issueRecoveryLink(
  storage: Pick<Storage, "saveRecoveryLink">,
  clock: Clock,
  input: { readonly memberId: string; readonly requestedBy?: string | undefined },
): IssueRecoveryLinkResult {
  const token = newToken();
  const now = clock();
  const saved = storage.saveRecoveryLink({
    memberId: input.memberId,
    tokenHash: sha256Hex(token),
    requestedBy: input.requestedBy,
    now,
  });
  if (!saved.ok) return saved;
  return { ok: true, token, expiresAt: recoveryExpiresAt(now) };
}

export type OperatorRecoveryResult =
  | { readonly ok: true; readonly memberName: string; readonly token: string }
  | { readonly ok: false; readonly reason: "member_not_found" };

/** Commande opérateur : le lien du membre actif de ce nom (sans distinguer la casse). */
export function issueRecoveryLinkByName(
  storage: Pick<Storage, "findActiveMemberByName" | "saveRecoveryLink">,
  clock: Clock,
  name: string,
): OperatorRecoveryResult {
  const member = storage.findActiveMemberByName(name);
  if (!member) return { ok: false, reason: "member_not_found" };
  const issued = issueRecoveryLink(storage, clock, { memberId: member.id });
  if (!issued.ok) return { ok: false, reason: "member_not_found" };
  return { ok: true, memberName: member.name, token: issued.token };
}

type PreviewResult =
  | { readonly ok: true; readonly preview: RecoveryPreview; readonly memberId: string }
  | { readonly ok: false; readonly reason: RecoveryFailure };

/** Ce que voit la personne d'un lien valable ; sinon pourquoi il ne sert pas. */
function previewRecovery(
  storage: Pick<Storage, "findRecoveryLink">,
  clock: Clock,
  token: string,
): PreviewResult {
  const found = storage.findRecoveryLink(sha256Hex(token), clock());
  if (!found) return { ok: false, reason: "recovery_not_found" };
  if (found.state !== "pending") return { ok: false, reason: `recovery_${found.state}` };
  return {
    ok: true,
    memberId: found.member.id,
    preview: { member: { name: found.member.name } },
  };
}

const STATUS = {
  recovery_not_found: 404,
  recovery_expired: 410,
  recovery_used: 410,
} as const satisfies Record<RecoveryFailure, 404 | 410>;

/** Ce que le challenge garde : le hash du jeton, jamais le jeton en clair. */
type PendingRecovery = { tokenHash: string };

/** Routes de récupération, montées sous `/api` par `src/server/app.ts`. */
export function recoveryRoutes(deps: AuthDeps) {
  const { storage, clock } = deps;

  return new Hono()
    .post("/members/:id/recovery-link", (c) => {
      const member = currentMember(c, deps);
      if (!member) return c.json({ error: "unauthorized" } as const, 401);
      const issued = issueRecoveryLink(storage, clock, {
        memberId: c.req.param("id"),
        requestedBy: member.id,
      });
      if (issued.ok) {
        return c.json({ token: issued.token, expiresAt: issued.expiresAt.toString() }, 201);
      }
      return issued.reason === "not_found"
        ? c.json({ error: "not_found" } as const, 404)
        : c.json({ error: "forbidden" } as const, 403);
    })

    .post("/recovery/preview", jsonBody(RecoveryTokenInput), (c) => {
      const previewed = previewRecovery(storage, clock, c.req.valid("json").token);
      if (!previewed.ok) {
        return c.json({ error: previewed.reason } as const, STATUS[previewed.reason]);
      }
      return c.json(previewed.preview, 200);
    })

    .post("/recovery/register/options", jsonBody(RecoveryTokenInput), async (c) => {
      const { token } = c.req.valid("json");
      const previewed = previewRecovery(storage, clock, token);
      if (!previewed.ok) {
        return c.json({ error: previewed.reason } as const, STATUS[previewed.reason]);
      }
      const pending: PendingRecovery = { tokenHash: sha256Hex(token) };
      const { challengeId, options } = await beginRegistration(deps, {
        memberId: previewed.memberId,
        userName: previewed.preview.member.name,
        payload: pending,
        kind: "recovery",
      });
      return c.json({ challengeId, options }, 200);
    })

    .post("/recovery/register/verify", jsonBody(RegistrationVerifyBody), async (c) => {
      const { challengeId, response } = c.req.valid("json");
      const finished = await finishRegistration(deps, {
        challengeId,
        response,
        userAgent: c.req.header("user-agent"),
        kind: "recovery",
      });
      if (!finished.ok) return c.json({ error: finished.reason } as const, 400);
      const pending = finished.payload as PendingRecovery;

      const consumed = storage.consumeRecoveryLink({
        tokenHash: pending.tokenHash,
        passkey: finished.passkey,
        now: clock(),
      });
      if (!consumed.ok) {
        return consumed.reason === "passkey_exists"
          ? c.json({ error: consumed.reason } as const, 409)
          : c.json({ error: consumed.reason } as const, STATUS[consumed.reason]);
      }

      setSessionCookie(c, createSession(storage, clock, consumed.memberId));
      return c.json({ me: requireMe(storage, consumed.memberId) }, 201);
    });
}
