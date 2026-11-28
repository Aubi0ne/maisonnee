/**
 * Invitations côté serveur (ADR 0004, 0011) : créer et révoquer (admins), lister (tous les
 * membres), puis rejoindre le foyer par passkey.
 *
 * - Le jeton (32 octets aléatoires, base64url) n'existe en clair qu'à la création ; seul son
 *   SHA-256 est stocké. Il voyage dans le corps des requêtes, jamais dans une URL.
 * - Rejoindre : `POST /join/preview` (que montre la page), puis `/join/register/options` et
 *   `/verify` (cérémonie WebAuthn, session ouverte à la fin). L'adhésion elle-même est le service
 *   `joinHousehold`, qui ignore WebAuthn pour que le seed puisse l'appeler.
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
import {
  HOUSEHOLD_CAPACITY,
  householdIsFull,
  isAvatarEmoji,
  validateMemberName,
} from "../household";
import type { NewPasskey, Storage, StoredInvitation, StoredMember } from "../storage/server";
import {
  CreateInvitationInput,
  invitationExpiresAt,
  JoinInput,
  JoinPreviewInput,
  remainingWholeDays,
  validateInvitationLabel,
  type InvitationView,
  type JoinFailure,
  type JoinPreview,
} from "./index";

const newToken = () =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");

export const toInvitationView = (
  invitation: StoredInvitation,
  now: Temporal.Instant,
): InvitationView => {
  const expiresAt = invitationExpiresAt(invitation.createdAt);
  return {
    id: invitation.id,
    label: invitation.label ?? null,
    createdAt: invitation.createdAt.toString(),
    expiresAt: expiresAt.toString(),
    expiresInDays: remainingWholeDays(expiresAt, now),
  };
};

export type CreateInvitationResult =
  | {
      readonly ok: true;
      /** Le jeton en clair : à montrer une seule fois, il n'est pas stocké. */
      readonly token: string;
      readonly invitation: InvitationView;
    }
  | { readonly ok: false; readonly reason: "forbidden" | "invalid_label" | "household_full" };

/** Un admin crée une invitation (« Pour qui ? » facultatif) si le foyer a encore de la place. */
export function createInvitation(
  storage: Pick<Storage, "createInvitation" | "listPendingInvitations">,
  clock: Clock,
  admin: Pick<StoredMember, "id" | "householdId" | "role">,
  input: { readonly label?: string | undefined } = {},
): CreateInvitationResult {
  if (admin.role !== "admin") return { ok: false, reason: "forbidden" };
  const label = validateInvitationLabel(input.label);
  if (!label.ok) return { ok: false, reason: "invalid_label" };

  const token = newToken();
  const now = clock();
  const id = crypto.randomUUID();
  const created = storage.createInvitation({
    id,
    householdId: admin.householdId,
    createdBy: admin.id,
    tokenHash: sha256Hex(token),
    label: label.label,
    now,
  });
  if (!created.ok) return created;
  return {
    ok: true,
    token,
    invitation: toInvitationView(
      {
        id,
        householdId: admin.householdId,
        createdBy: admin.id,
        label: label.label,
        createdAt: now,
      },
      now,
    ),
  };
}

export type JoinCheck =
  | {
      readonly ok: true;
      readonly householdId: string;
      readonly name: string;
      readonly emoji: string | undefined;
    }
  | { readonly ok: false; readonly reason: JoinFailure };

type PreviewResult =
  | { readonly ok: true; readonly preview: JoinPreview; readonly householdId: string }
  | { readonly ok: false; readonly reason: JoinFailure };

/** Ce que voit l'invité d'une invitation en attente ; sinon pourquoi elle ne sert pas. */
export function previewInvitation(
  storage: Pick<Storage, "findInvitationByToken">,
  clock: Clock,
  token: string,
): PreviewResult {
  const found = storage.findInvitationByToken(sha256Hex(token), clock());
  if (!found) return { ok: false, reason: "invitation_not_found" };
  if (found.state !== "pending") return { ok: false, reason: `invitation_${found.state}` };
  return {
    ok: true,
    householdId: found.household.id,
    preview: {
      household: { name: found.household.name },
      invitedBy: found.invitedBy,
      label: found.invitation.label ?? null,
    },
  };
}

/**
 * Valide, avant la cérémonie WebAuthn, que cette personne peut rejoindre avec ce nom et cet
 * avatar. Le stockage re-vérifie tout dans la transaction d'adhésion.
 */
export function checkJoin(
  storage: Pick<Storage, "findInvitationByToken" | "listMembers">,
  clock: Clock,
  input: JoinInput,
): JoinCheck {
  const previewed = previewInvitation(storage, clock, input.token);
  if (!previewed.ok) return previewed;
  if (input.emoji !== undefined && !isAvatarEmoji(input.emoji)) {
    return { ok: false, reason: "invalid_avatar" };
  }
  const members = storage.listMembers(previewed.householdId);
  // Les invitations comptent déjà dans la capacité : seule une teinte manquante peut bloquer.
  if (members.length >= HOUSEHOLD_CAPACITY) return { ok: false, reason: "household_full" };
  const checked = validateMemberName(
    input.name,
    members.map((member) => member.name),
  );
  if (!checked.ok) {
    return { ok: false, reason: checked.reason === "taken" ? "name_taken" : "invalid_member_name" };
  }
  const name = checked.name;
  return { ok: true, householdId: previewed.householdId, name, emoji: input.emoji };
}

export type JoinHouseholdOptions = {
  /** Identifiant du futur membre, quand il est déjà connu (il sert de `user.id` WebAuthn). */
  readonly memberId?: string | undefined;
  readonly passkey?: NewPasskey | undefined;
};

export type JoinHouseholdResult =
  | { readonly ok: true; readonly householdId: string; readonly memberId: string }
  | { readonly ok: false; readonly reason: JoinFailure };

/**
 * Fait entrer un membre avec un jeton d'invitation : rôle membre, première teinte libre,
 * invitation utilisée, en une transaction. Ignore WebAuthn (la passkey est une donnée optionnelle).
 */
export function joinHousehold(
  storage: Pick<Storage, "joinHousehold">,
  clock: Clock,
  input: JoinInput,
  options: JoinHouseholdOptions = {},
): JoinHouseholdResult {
  if (input.emoji !== undefined && !isAvatarEmoji(input.emoji)) {
    return { ok: false, reason: "invalid_avatar" };
  }
  return storage.joinHousehold({
    tokenHash: sha256Hex(input.token),
    memberId: options.memberId ?? crypto.randomUUID(),
    name: input.name,
    emoji: input.emoji,
    passkey: options.passkey,
    now: clock(),
  });
}

const STATUS = {
  invitation_not_found: 404,
  invitation_expired: 410,
  invitation_revoked: 410,
  invitation_used: 410,
  invalid_member_name: 400,
  invalid_avatar: 400,
  name_taken: 409,
  household_full: 409,
} as const satisfies Record<JoinFailure, 404 | 410 | 400 | 409>;

type PendingJoin = { token: string; name: string; emoji: string | undefined; memberId: string };

/** Routes d'invitation et d'adhésion, montées sous `/api` par `src/server/app.ts`. */
export function invitationRoutes(deps: AuthDeps) {
  const { storage, clock } = deps;

  return new Hono()
    .get("/invitations", (c) => {
      const member = currentMember(c, deps);
      if (!member) return c.json({ error: "unauthorized" } as const, 401);
      const now = clock();
      const pending = storage.listPendingInvitations(member.householdId, now);
      const full = householdIsFull(storage.listMembers(member.householdId).length, pending.length);
      return c.json(
        { invitations: pending.map((invitation) => toInvitationView(invitation, now)), full },
        200,
      );
    })

    .post("/invitations", jsonBody(CreateInvitationInput), (c) => {
      const member = currentMember(c, deps);
      if (!member) return c.json({ error: "unauthorized" } as const, 401);
      const created = createInvitation(storage, clock, member, c.req.valid("json"));
      if (created.ok) return c.json({ token: created.token, invitation: created.invitation }, 201);
      const status = { forbidden: 403, invalid_label: 400, household_full: 409 } as const;
      return c.json({ error: created.reason } as const, status[created.reason]);
    })

    .post("/invitations/:id/revoke", (c) => {
      const member = currentMember(c, deps);
      if (!member) return c.json({ error: "unauthorized" } as const, 401);
      if (member.role !== "admin") return c.json({ error: "forbidden" } as const, 403);
      const revoked = storage.revokeInvitation({
        id: c.req.param("id"),
        householdId: member.householdId,
        now: clock(),
      });
      if (revoked.ok) return c.body(null, 204);
      return revoked.reason === "not_found"
        ? c.json({ error: "not_found" } as const, 404)
        : c.json({ error: "invitation_not_pending" } as const, 409);
    })

    .post("/join/preview", jsonBody(JoinPreviewInput), (c) => {
      const previewed = previewInvitation(storage, clock, c.req.valid("json").token);
      if (!previewed.ok) {
        return c.json({ error: previewed.reason } as const, STATUS[previewed.reason]);
      }
      return c.json(previewed.preview, 200);
    })

    .post("/join/register/options", jsonBody(JoinInput), async (c) => {
      const input = c.req.valid("json");
      const checked = checkJoin(storage, clock, input);
      if (!checked.ok) return c.json({ error: checked.reason } as const, STATUS[checked.reason]);

      const memberId = crypto.randomUUID();
      const pending: PendingJoin = {
        token: input.token,
        name: checked.name,
        emoji: checked.emoji,
        memberId,
      };
      const { challengeId, options } = await beginRegistration(deps, {
        memberId,
        userName: checked.name,
        payload: pending,
      });
      return c.json({ challengeId, options }, 200);
    })

    .post("/join/register/verify", jsonBody(RegistrationVerifyBody), async (c) => {
      const { challengeId, response } = c.req.valid("json");
      const finished = await finishRegistration(deps, {
        challengeId,
        response,
        userAgent: c.req.header("user-agent"),
      });
      if (!finished.ok) return c.json({ error: finished.reason } as const, 400);
      const pending = finished.payload as PendingJoin;

      const joined = joinHousehold(
        storage,
        clock,
        { token: pending.token, name: pending.name, emoji: pending.emoji },
        { memberId: pending.memberId, passkey: finished.passkey },
      );
      if (!joined.ok) return c.json({ error: joined.reason } as const, STATUS[joined.reason]);

      setSessionCookie(c, createSession(storage, clock, joined.memberId));
      return c.json({ me: requireMe(storage, joined.memberId) }, 201);
    });
}
