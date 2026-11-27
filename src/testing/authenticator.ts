/**
 * Authentificateur WebAuthn logiciel pour les tests d'API : il fabrique de vraies réponses
 * d'enregistrement (attestation « none », ES256) et de connexion que `@simplewebauthn/server`
 * vérifie comme celles d'un navigateur.
 */
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoBase64URL, isoCBOR } from "@simplewebauthn/server/helpers";

const FLAG_UP = 0x01;
const FLAG_UV = 0x04;
const FLAG_AT = 0x40;

export type SoftwareAuthenticator = {
  readonly credentialId: string;
  readonly register: (
    options: PublicKeyCredentialCreationOptionsJSON,
  ) => Promise<RegistrationResponseJSON>;
  readonly authenticate: (
    options: PublicKeyCredentialRequestOptionsJSON,
  ) => Promise<AuthenticationResponseJSON>;
};

export type SoftwareAuthenticatorOptions = {
  readonly rpId: string;
  readonly origin: string;
};

const sha256 = async (data: Uint8Array) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(data)));

const concat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

const u32 = (value: number) =>
  new Uint8Array([value >>> 24, value >>> 16, value >>> 8, value].map((b) => b & 0xff));

const text = (value: string) => new TextEncoder().encode(value);

/** Entier ASN.1 DER positif minimal pour une moitié (r ou s) de signature. */
function derInteger(raw: Uint8Array): Uint8Array {
  let start = 0;
  while (start < raw.length - 1 && raw[start] === 0) start += 1;
  const body = raw.slice(start);
  const padded = (body[0] ?? 0) >= 0x80 ? concat(new Uint8Array([0]), body) : body;
  return concat(new Uint8Array([0x02, padded.length]), padded);
}

/** WebCrypto signe en r‖s ; WebAuthn attend de l'ASN.1 DER. */
function toDer(signature: Uint8Array): Uint8Array<ArrayBuffer> {
  const half = signature.length / 2;
  const body = concat(derInteger(signature.slice(0, half)), derInteger(signature.slice(half)));
  return concat(new Uint8Array([0x30, body.length]), body);
}

export async function createSoftwareAuthenticator({
  rpId,
  origin,
}: SoftwareAuthenticatorOptions): Promise<SoftwareAuthenticator> {
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
  ]);
  const jwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
  const x = new Uint8Array(Buffer.from(jwk.x ?? "", "base64url"));
  const y = new Uint8Array(Buffer.from(jwk.y ?? "", "base64url"));
  const credentialIdBytes = crypto.getRandomValues(new Uint8Array(16));
  const credentialId = isoBase64URL.fromBuffer(credentialIdBytes);
  const rpIdHash = await sha256(text(rpId));
  let counter = 0;
  let userHandle: string | undefined;

  const clientData = (type: string, challenge: string) =>
    text(JSON.stringify({ type, challenge, origin, crossOrigin: false }));

  return {
    credentialId,

    register: async (options) => {
      userHandle = options.user.id;
      const coseKey = new Map<number, number | Uint8Array>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, x],
        [-3, y],
      ]);
      const authData = concat(
        rpIdHash,
        new Uint8Array([FLAG_UP | FLAG_UV | FLAG_AT]),
        u32(counter),
        new Uint8Array(16),
        new Uint8Array([credentialIdBytes.length >> 8, credentialIdBytes.length & 0xff]),
        credentialIdBytes,
        isoCBOR.encode(coseKey),
      );
      const attestationObject = isoCBOR.encode(
        new Map<string, string | Map<string, never> | Uint8Array>([
          ["fmt", "none"],
          ["attStmt", new Map<string, never>()],
          ["authData", authData],
        ]),
      );
      return {
        id: credentialId,
        rawId: credentialId,
        type: "public-key",
        clientExtensionResults: {},
        authenticatorAttachment: "platform",
        response: {
          clientDataJSON: isoBase64URL.fromBuffer(clientData("webauthn.create", options.challenge)),
          attestationObject: isoBase64URL.fromBuffer(attestationObject),
          transports: ["internal"],
        },
      };
    },

    authenticate: async (options) => {
      counter += 1;
      const clientDataJSON = clientData("webauthn.get", options.challenge);
      const authData = concat(rpIdHash, new Uint8Array([FLAG_UP | FLAG_UV]), u32(counter));
      const signed = concat(authData, await sha256(clientDataJSON));
      const signature = new Uint8Array(
        await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, signed),
      );
      return {
        id: credentialId,
        rawId: credentialId,
        type: "public-key",
        clientExtensionResults: {},
        authenticatorAttachment: "platform",
        response: {
          clientDataJSON: isoBase64URL.fromBuffer(clientDataJSON),
          authenticatorData: isoBase64URL.fromBuffer(authData),
          signature: isoBase64URL.fromBuffer(toDer(signature)),
          ...(userHandle ? { userHandle } : {}),
        },
      };
    },
  };
}
