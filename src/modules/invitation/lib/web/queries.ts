import { queryOptions } from "@tanstack/react-query";
import { api } from "../../../../web/lib/api";
import type { InvitationFailure, InvitationView, JoinPreview } from "../../index";

/** Les invitations en attente, et si le foyer est complet (membres + invitations = 8). */
export const invitationsQuery = queryOptions({
  queryKey: ["invitations"],
  queryFn: async (): Promise<{ invitations: readonly InvitationView[]; full: boolean }> => {
    const res = await api.invitations.$get();
    if (!res.ok) throw new Error(`GET /api/invitations : ${res.status}`);
    return res.json();
  },
});

export type CreateLinkOutcome =
  | { readonly ok: true; readonly link: string }
  | { readonly ok: false; readonly reason: "full" | "too_long" | "failed" };

/**
 * Crée l'invitation et rend son lien `ORIGIN/rejoindre#<jeton>` : le jeton ne reparaît jamais,
 * seul son hash est stocké. Un échec réseau devient « failed ».
 */
export async function createInvitationLink(label: string): Promise<CreateLinkOutcome> {
  try {
    const res = await api.invitations.$post({ json: label.trim() ? { label } : {} });
    if (res.status === 409) return { ok: false, reason: "full" };
    if (res.status === 400) return { ok: false, reason: "too_long" };
    if (!res.ok) return { ok: false, reason: "failed" };
    const { token } = await res.json();
    return { ok: true, link: `${window.location.origin}/rejoindre#${token}` };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

export async function revokeInvitation(id: string): Promise<boolean> {
  try {
    const res = await api.invitations[":id"].revoke.$post({ param: { id } });
    return res.ok;
  } catch {
    return false;
  }
}

export type PreviewOutcome =
  | { readonly ok: true; readonly preview: JoinPreview }
  | { readonly ok: false; readonly reason: InvitationFailure | "unavailable" };

const INVITATION_FAILURES = new Set<string>([
  "invitation_not_found",
  "invitation_expired",
  "invitation_revoked",
  "invitation_used",
]);

/** Ce que la page montre d'une invitation : le jeton part dans le corps de la requête. */
export async function previewInvitation(token: string): Promise<PreviewOutcome> {
  try {
    const res = await api.join.preview.$post({ json: { token } });
    if (res.ok) return { ok: true, preview: await res.json() };
    if (res.status === 404 || res.status === 410) {
      const { error } = (await res.json()) as { error: string };
      if (INVITATION_FAILURES.has(error)) {
        return { ok: false, reason: error as InvitationFailure };
      }
    }
    return { ok: false, reason: "unavailable" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
