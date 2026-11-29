import {
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
} from "@simplewebauthn/browser";
import { api } from "../../../../web/lib/api";
import type { Me } from "../../../household";
import type { RecoveryFailure } from "../../index";

export type RecoverOutcome =
  | { readonly ok: true; readonly me: Me }
  | {
      readonly ok: false;
      readonly reason: RecoveryFailure | "passkey_exists" | "cancelled" | "failed";
    };

const REFUSALS = new Set<string>([
  "recovery_not_found",
  "recovery_expired",
  "recovery_used",
  "passkey_exists",
]);

/** Le motif d'un refus du serveur, ou « failed » s'il n'est pas reconnu. */
async function refusal(res: { json: () => Promise<unknown> }): Promise<RecoverOutcome> {
  const { error } = (await res.json().catch(() => ({ error: "" }))) as { error: string };
  const reason = REFUSALS.has(error) ? (error as RecoveryFailure | "passkey_exists") : "failed";
  return { ok: false, reason };
}

/**
 * Récupère l'accès : options, nouvelle passkey de cet appareil (les anciennes restent), puis
 * vérification (le serveur ouvre la session et consomme le lien). Un échec réseau devient « failed ».
 */
export async function recoverWithPasskey(token: string): Promise<RecoverOutcome> {
  try {
    const optionsRes = await api.recovery.register.options.$post({ json: { token } });
    if (!optionsRes.ok) return await refusal(optionsRes);
    const { challengeId, options } = await optionsRes.json();

    let response;
    try {
      response = await startRegistration({
        optionsJSON: options as unknown as PublicKeyCredentialCreationOptionsJSON,
      });
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : "";
      return {
        ok: false,
        reason:
          code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" ? "passkey_exists" : "cancelled",
      };
    }

    const verifyRes = await api.recovery.register.verify.$post({ json: { challengeId, response } });
    if (!verifyRes.ok) return await refusal(verifyRes);
    return { ok: true, me: (await verifyRes.json()).me };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
