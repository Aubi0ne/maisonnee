import {
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { api } from "../../../../web/lib/api";
import type { CreateHouseholdFailure, CreateHouseholdInput, Me } from "../../../household";

export type CreateHouseholdOutcome =
  | { readonly ok: true; readonly me: Me }
  | {
      readonly ok: false;
      readonly reason: CreateHouseholdFailure | "household_exists" | "cancelled" | "failed";
    };

export type SignInOutcome =
  | { readonly ok: true; readonly me: Me }
  | { readonly ok: false; readonly reason: "unknown_passkey" | "cancelled" | "failed" | "aborted" };

/** Une cérémonie WebAuthn annulée ou refusée par la personne (ou relancée par une autre). */
function ceremonyFailure(error: unknown): "cancelled" | "aborted" {
  const name = error instanceof Error ? error.name : "";
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : "";
  return name === "AbortError" || code === "ERROR_CEREMONY_ABORTED" ? "aborted" : "cancelled";
}

/**
 * Crée le foyer : options, passkey de l'appareil, puis vérification (le serveur ouvre la session).
 * Un échec réseau (fetch rejeté) devient une issue « failed » : l'écran affiche un message et
 * laisse réessayer, au lieu de rester bloqué en chargement.
 */
export async function createHouseholdWithPasskey(
  input: CreateHouseholdInput,
): Promise<CreateHouseholdOutcome> {
  try {
    const optionsRes = await api.household.register.options.$post({ json: input });
    if (optionsRes.status === 409) return { ok: false, reason: "household_exists" };
    if (optionsRes.status === 400) {
      const { error } = await optionsRes.json();
      return { ok: false, reason: error === "invalid_input" ? "failed" : error };
    }
    if (!optionsRes.ok) return { ok: false, reason: "failed" };
    const { challengeId, options } = await optionsRes.json();

    let response;
    try {
      response = await startRegistration({
        optionsJSON: options as unknown as PublicKeyCredentialCreationOptionsJSON,
      });
    } catch {
      return { ok: false, reason: "cancelled" };
    }

    const verifyRes = await api.household.register.verify.$post({
      json: { challengeId, response },
    });
    if (verifyRes.status === 409) return { ok: false, reason: "household_exists" };
    if (!verifyRes.ok) return { ok: false, reason: "failed" };
    return { ok: true, me: (await verifyRes.json()).me };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/**
 * Connexion sans identifiant. `autofill` ouvre la cérémonie en médiation conditionnelle (la passkey
 * est proposée par le champ `username webauthn`) ; sinon c'est le geste explicite du bouton.
 * Un échec réseau devient « failed » : l'écran affiche un message et laisse réessayer.
 */
export async function signInWithPasskey({
  autofill,
}: {
  autofill: boolean;
}): Promise<SignInOutcome> {
  try {
    const optionsRes = await api.auth.login.options.$post({ json: {} });
    if (!optionsRes.ok) return { ok: false, reason: "failed" };
    const { challengeId, options } = await optionsRes.json();

    let response;
    try {
      response = await startAuthentication({
        optionsJSON: options as unknown as PublicKeyCredentialRequestOptionsJSON,
        useBrowserAutofill: autofill,
      });
    } catch (error) {
      return { ok: false, reason: ceremonyFailure(error) };
    }

    const verifyRes = await api.auth.login.verify.$post({ json: { challengeId, response } });
    if (verifyRes.status === 401) {
      const { error } = await verifyRes.json();
      return { ok: false, reason: error === "unknown_passkey" ? "unknown_passkey" : "failed" };
    }
    if (!verifyRes.ok) return { ok: false, reason: "failed" };
    return { ok: true, me: (await verifyRes.json()).me };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

export async function logout(): Promise<boolean> {
  const res = await api.auth.logout.$post();
  return res.ok;
}

export type AddPasskeyOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "exists" | "cancelled" | "failed" };

/**
 * Ajoute une passkey sur cet appareil : options du serveur (qui exclut celles déjà enregistrées),
 * cérémonie du navigateur, puis vérification. Un échec réseau devient « failed ».
 */
export async function addPasskeyOnThisDevice(): Promise<AddPasskeyOutcome> {
  try {
    const optionsRes = await api.me.passkeys.options.$post({ json: {} });
    if (!optionsRes.ok) return { ok: false, reason: "failed" };
    const { challengeId, options } = await optionsRes.json();

    let response;
    try {
      response = await startRegistration({
        optionsJSON: options as unknown as PublicKeyCredentialCreationOptionsJSON,
      });
    } catch (error) {
      // L'appareil a déjà l'une des passkeys exclues par le serveur : rien à ajouter.
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : "";
      return {
        ok: false,
        reason: code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" ? "exists" : "cancelled",
      };
    }

    const verifyRes = await api.me.passkeys.verify.$post({ json: { challengeId, response } });
    if (verifyRes.status === 409) return { ok: false, reason: "exists" };
    return verifyRes.ok ? { ok: true } : { ok: false, reason: "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

export async function deletePasskey(id: string): Promise<boolean> {
  try {
    const res = await api.me.passkeys[":id"].$delete({ param: { id } });
    return res.ok;
  } catch {
    return false;
  }
}
