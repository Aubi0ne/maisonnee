import { api } from "../../../../web/lib/api";
import type { RecoveryFailure, RecoveryPreview } from "../../index";

export type CreateLinkOutcome =
  | { readonly ok: true; readonly link: string }
  | { readonly ok: false; readonly reason: "failed" };

/**
 * Génère le lien de récupération du membre et rend `ORIGIN/recuperation#<jeton>` : le jeton ne
 * reparaît jamais, seul son hash est stocké. Un échec réseau devient « failed ».
 */
export async function createRecoveryLink(memberId: string): Promise<CreateLinkOutcome> {
  try {
    const res = await api.members[":id"]["recovery-link"].$post({ param: { id: memberId } });
    if (!res.ok) return { ok: false, reason: "failed" };
    const body = (await res.json()) as { token: string };
    return { ok: true, link: `${window.location.origin}/recuperation#${body.token}` };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

export type PreviewOutcome =
  | { readonly ok: true; readonly preview: RecoveryPreview }
  | { readonly ok: false; readonly reason: RecoveryFailure | "unavailable" };

const RECOVERY_FAILURES = new Set<string>([
  "recovery_not_found",
  "recovery_expired",
  "recovery_used",
]);

/** Ce que la page montre d'un lien : le jeton part dans le corps de la requête. */
export async function previewRecovery(token: string): Promise<PreviewOutcome> {
  try {
    const res = await api.recovery.preview.$post({ json: { token } });
    if (res.ok) return { ok: true, preview: await res.json() };
    if (res.status === 404 || res.status === 410) {
      const { error } = (await res.json()) as { error: string };
      if (RECOVERY_FAILURES.has(error)) return { ok: false, reason: error as RecoveryFailure };
    }
    return { ok: false, reason: "unavailable" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
