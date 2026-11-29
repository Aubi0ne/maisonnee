/**
 * Lien de récupération (ADR 0004, 0011 ; GLOSSARY : Lien de récupération) : règles pures partagées
 * serveur + web. Un admin le génère pour un autre membre qui a perdu ses appareils ; il est à
 * usage unique, valable 24 h, et seul le hash de son jeton est stocké. Aucune I/O : l'instant est
 * un paramètre, l'accès au stockage vit dans `server.ts`.
 */
import { z } from "zod";

/**
 * Durée de validité d'un lien, depuis sa création. En heures plutôt qu'en `Temporal.Duration` : ce
 * module est aussi chargé par le navigateur, qui n'a pas forcément `Temporal` au chargement.
 */
export const RECOVERY_TTL_HOURS = 24;

export type RecoveryState = "pending" | "used" | "expired";

export type RecoveryTimes = {
  readonly createdAt: Temporal.Instant;
  readonly usedAt?: Temporal.Instant | undefined;
};

export function recoveryExpiresAt(createdAt: Temporal.Instant): Temporal.Instant {
  return createdAt.add({ hours: RECOVERY_TTL_HOURS });
}

/** Utilisé s'il a servi, expiré au-delà de 24 h après sa création (24 h pile : encore valable). */
export function recoveryState(link: RecoveryTimes, now: Temporal.Instant): RecoveryState {
  if (link.usedAt) return "used";
  if (Temporal.Instant.compare(now, recoveryExpiresAt(link.createdAt)) > 0) return "expired";
  return "pending";
}

/** Pourquoi un lien ne peut pas (ou plus) servir ; un lien remplacé n'existe plus : introuvable. */
export type RecoveryFailure = "recovery_not_found" | "recovery_expired" | "recovery_used";

/** Corps de l'aperçu et du début de la récupération : le jeton voyage dans le corps, jamais l'URL. */
export const RecoveryTokenInput = z.object({ token: z.string().min(1) });

/** Ce que la page « Récupération » montre d'un lien valable. */
export type RecoveryPreview = { readonly member: { readonly name: string } };
