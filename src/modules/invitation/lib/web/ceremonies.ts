import {
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
} from "@simplewebauthn/browser";
import { api } from "../../../../web/lib/api";
import type { Me } from "../../../household";
import type { InvitationFailure, JoinFailure } from "../../index";

export type JoinOutcome =
  | { readonly ok: true; readonly me: Me }
  | { readonly ok: false; readonly reason: JoinFailure | "cancelled" | "failed" };

const JOIN_FAILURES = new Set<string>([
  "invitation_not_found",
  "invitation_expired",
  "invitation_revoked",
  "invitation_used",
  "invalid_member_name",
  "name_taken",
  "invalid_avatar",
  "household_full",
] satisfies readonly (InvitationFailure | JoinFailure)[]);

/** Le motif d'un refus du serveur, ou « failed » s'il n'est pas reconnu. */
async function refusal(res: { json: () => Promise<unknown> }): Promise<JoinOutcome> {
  const { error } = (await res.json().catch(() => ({ error: "" }))) as { error: string };
  return {
    ok: false,
    reason: JOIN_FAILURES.has(error) ? (error as JoinFailure) : "failed",
  };
}

/**
 * Rejoint le foyer : options, passkey de l'appareil, puis vérification (le serveur ouvre la
 * session). Un échec réseau devient « failed » : l'écran laisse réessayer.
 */
export async function joinWithPasskey(input: {
  token: string;
  name: string;
  emoji?: string;
}): Promise<JoinOutcome> {
  try {
    const optionsRes = await api.join.register.options.$post({ json: input });
    if (!optionsRes.ok) return await refusal(optionsRes);
    const { challengeId, options } = await optionsRes.json();

    let response;
    try {
      response = await startRegistration({
        optionsJSON: options as unknown as PublicKeyCredentialCreationOptionsJSON,
      });
    } catch {
      return { ok: false, reason: "cancelled" };
    }

    const verifyRes = await api.join.register.verify.$post({ json: { challengeId, response } });
    if (!verifyRes.ok) return await refusal(verifyRes);
    return { ok: true, me: (await verifyRes.json()).me };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
