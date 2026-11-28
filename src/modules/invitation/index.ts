/**
 * Invitations (ADR 0004, 0011 ; GLOSSARY : Invitation) : règles pures partagées serveur + web.
 * Une invitation est un lien à usage unique, valable 7 jours ; seul le hash de son jeton est
 * stocké. Aucune I/O : l'instant est un paramètre, l'accès au stockage vit dans `server.ts`.
 */
import { z } from "zod";
import { MEMBER_NAME_MAX } from "../household";

/**
 * Durée de validité d'une invitation, depuis sa création. En jours plutôt qu'en `Temporal.Duration` :
 * ce module est aussi chargé par le navigateur, qui n'a pas forcément `Temporal` au chargement.
 */
export const INVITATION_TTL_DAYS = 7;
/** Longueur maximale du « Pour qui ? » (un prénom : même limite qu'un nom de membre). */
export const INVITATION_LABEL_MAX = MEMBER_NAME_MAX;

export type InvitationState = "pending" | "used" | "revoked" | "expired";

export type InvitationTimes = {
  readonly createdAt: Temporal.Instant;
  readonly usedAt?: Temporal.Instant | undefined;
  readonly revokedAt?: Temporal.Instant | undefined;
};

export function invitationExpiresAt(createdAt: Temporal.Instant): Temporal.Instant {
  return createdAt.add({ hours: INVITATION_TTL_DAYS * 24 });
}

/** Jours entiers avant l'expiration (0 : moins d'un jour) ; jamais négatif. */
export function remainingWholeDays(expiresAt: Temporal.Instant, now: Temporal.Instant): number {
  const hours = now.until(expiresAt, { largestUnit: "hours" }).total("hours");
  return Math.max(0, Math.floor(hours / 24));
}

/**
 * État d'une invitation à l'instant `now` : utilisée si consommée, révoquée si révoquée, expirée
 * au-delà de 7 jours après sa création, en attente sinon.
 */
export function invitationState(
  invitation: InvitationTimes,
  now: Temporal.Instant,
): InvitationState {
  if (invitation.usedAt) return "used";
  if (invitation.revokedAt) return "revoked";
  if (Temporal.Instant.compare(now, invitationExpiresAt(invitation.createdAt)) > 0) {
    return "expired";
  }
  return "pending";
}

/** « Pour qui ? » : optionnel ; vide après `trim`, il n'y a pas de nom. */
export function validateInvitationLabel(
  raw: string | undefined,
):
  | { readonly ok: true; readonly label: string | undefined }
  | { readonly ok: false; readonly reason: "too_long" } {
  const label = raw?.trim() ?? "";
  if (label.length === 0) return { ok: true, label: undefined };
  if (Array.from(label).length > INVITATION_LABEL_MAX) return { ok: false, reason: "too_long" };
  return { ok: true, label };
}

/** Pourquoi une invitation ne peut pas (ou plus) servir. */
export type InvitationFailure =
  | "invitation_not_found"
  | "invitation_expired"
  | "invitation_revoked"
  | "invitation_used";

/** Pourquoi on ne peut pas rejoindre le foyer avec cette invitation. */
export type JoinFailure =
  | InvitationFailure
  | "invalid_member_name"
  | "name_taken"
  | "invalid_avatar"
  | "household_full";

/** Corps de la création d'une invitation. */
export const CreateInvitationInput = z.object({ label: z.string().optional() });
export type CreateInvitationInput = z.infer<typeof CreateInvitationInput>;

/** Corps de l'aperçu d'une invitation : le jeton voyage dans le corps, jamais dans l'URL. */
export const JoinPreviewInput = z.object({ token: z.string().min(1) });

/** Corps du début d'adhésion : jeton, nom choisi et avatar (emoji de la grille, sinon initiales). */
export const JoinInput = z.object({
  token: z.string().min(1),
  name: z.string(),
  emoji: z.string().optional(),
});
export type JoinInput = z.infer<typeof JoinInput>;

/** Une invitation en attente telle que la voient les écrans (jamais son jeton). */
export type InvitationView = {
  readonly id: string;
  readonly label: string | null;
  readonly createdAt: string;
  readonly expiresAt: string;
  /** Jours entiers restants à l'instant de la réponse (0 : moins d'un jour). */
  readonly expiresInDays: number;
};

/** Ce que la page « Rejoindre » montre d'une invitation en attente. */
export type JoinPreview = {
  readonly household: { readonly name: string };
  readonly invitedBy: { readonly name: string };
  readonly label: string | null;
};
