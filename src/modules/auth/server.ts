/**
 * Authentification côté serveur (ADR 0004, 0011) : cérémonies WebAuthn (`@simplewebauthn/server`),
 * sessions maison et garde CSRF par origine.
 *
 * - Création du foyer : `POST /household/register/options` puis `/verify` (le foyer et sa passkey
 *   sont créés ensemble, seulement sur une instance vide) ; la création elle-même est le service
 *   `createHousehold` du module household, qui ignore WebAuthn.
 * - Connexion sans identifiant : `POST /auth/login/options` puis `/verify` (passkey découvrable).
 * - Sessions : jeton aléatoire de 32 octets en cookie `__Host-session` ; seul son SHA-256 est
 *   stocké. Valable 30 j, prolongée au plus une fois par 24 h d'usage.
 * - Challenges : usage unique, 5 min, gardés côté serveur.
 */
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { validator } from "hono/validator";
import { z } from "zod";
import type { Clock } from "../clock";
import { CreateHouseholdInput, validateNewHousehold, type Me } from "../household";
import { createHousehold, getMe } from "../household/server";
import type { Storage } from "../storage/server";
import {
  challengeExpiresAt,
  deviceName,
  nextSessionExpiry,
  sessionIsValid,
  SESSION_COOKIE,
  SESSION_TTL,
} from "./index";

export type AuthDeps = {
  readonly storage: Storage;
  readonly clock: Clock;
  /** Identifiant de la partie de confiance WebAuthn (domaine de l'app). */
  readonly rpId: string;
  /** Origine exacte vue par le navigateur ; sert aussi de garde CSRF. */
  readonly origin: string;
};

const RP_NAME = "Maisonnée";
const COOKIE_NAME = SESSION_COOKIE.replace("__Host-", "");
const SESSION_MAX_AGE_SECONDS = SESSION_TTL.total("seconds");

const sha256Hex = (value: string) => new Bun.CryptoHasher("sha256").update(value).digest("hex");

function newSessionToken(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
}

function setSessionCookie(c: Context, token: string) {
  setCookie(c, COOKIE_NAME, token, {
    prefix: "host",
    httpOnly: true,
    sameSite: "Lax",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

function clearSessionCookie(c: Context) {
  deleteCookie(c, COOKIE_NAME, { prefix: "host", secure: true, path: "/" });
}

/**
 * Ouvre une session pour ce membre et renvoie son jeton (le seul moment où il existe en clair).
 * Utilisé par les routes de connexion et par le seed, qui n'a pas de passkey.
 */
export function createSession(
  storage: Pick<Storage, "createSession">,
  clock: Clock,
  memberId: string,
): string {
  const now = clock();
  const token = newSessionToken();
  storage.createSession({
    tokenHash: sha256Hex(token),
    memberId,
    now,
    expiresAt: now.add(SESSION_TTL),
  });
  return token;
}

/**
 * CSRF (ADR 0004) : toute mutation doit porter l'en-tête `Origin` de l'app ; sinon 403. Les
 * navigateurs l'envoient sur chaque POST, y compris les `fetch` du même site.
 */
export function originGuard(origin: string) {
  return createMiddleware(async (c, next) => {
    const safe = c.req.method === "GET" || c.req.method === "HEAD" || c.req.method === "OPTIONS";
    if (!safe && c.req.header("origin") !== origin) {
      return c.json({ error: "forbidden_origin" } as const, 403);
    }
    await next();
    return undefined;
  });
}

/**
 * Le membre de la session portée par le cookie. Une session inconnue ou expirée donne `undefined`
 * (et est supprimée) ; une session valide est prolongée si la dernière prolongation date de 24 h.
 */
function resolveSession(c: Context, { storage, clock }: AuthDeps) {
  const token = getCookie(c, COOKIE_NAME, "host");
  if (!token) return undefined;
  const tokenHash = sha256Hex(token);
  const session = storage.findSession(tokenHash);
  if (!session) return undefined;
  const now = clock();
  if (!sessionIsValid(session, now)) {
    storage.deleteSession(tokenHash);
    return undefined;
  }
  const expiresAt = nextSessionExpiry(session, now);
  if (expiresAt) {
    storage.extendSession(tokenHash, now, expiresAt);
    setSessionCookie(c, token);
  }
  return { memberId: session.memberId, tokenHash };
}

// Formes JSON produites par `@simplewebauthn/browser` (types du paquet) : le point d'entrée décrit
// les champs utiles à la vérification. `clientExtensionResults` est accepté comme une valeur opaque
// puis normalisé : le serveur ne lit aucune extension client.
const Base64Url = z.string().min(1);
const AuthenticatorAttachment = z.enum(["cross-platform", "platform"]);

const RegistrationResponse = z
  .object({
    id: Base64Url,
    rawId: Base64Url,
    response: z.object({
      clientDataJSON: Base64Url,
      attestationObject: Base64Url,
      authenticatorData: Base64Url.optional(),
      transports: z.array(z.string()).optional(),
      publicKeyAlgorithm: z.number().optional(),
      publicKey: Base64Url.optional(),
    }),
    authenticatorAttachment: AuthenticatorAttachment.optional(),
    clientExtensionResults: z.unknown(),
    type: z.literal("public-key"),
  })
  .transform((value): RegistrationResponseJSON => ({
    id: value.id,
    rawId: value.rawId,
    response: {
      clientDataJSON: value.response.clientDataJSON,
      attestationObject: value.response.attestationObject,
      ...(value.response.authenticatorData === undefined
        ? {}
        : { authenticatorData: value.response.authenticatorData }),
      ...(value.response.transports === undefined ? {} : { transports: value.response.transports }),
      ...(value.response.publicKeyAlgorithm === undefined
        ? {}
        : { publicKeyAlgorithm: value.response.publicKeyAlgorithm }),
      ...(value.response.publicKey === undefined ? {} : { publicKey: value.response.publicKey }),
    },
    clientExtensionResults: {},
    ...(value.authenticatorAttachment === undefined
      ? {}
      : { authenticatorAttachment: value.authenticatorAttachment }),
    type: value.type,
  }));
const AuthenticationResponse = z
  .object({
    id: Base64Url,
    rawId: Base64Url,
    response: z.object({
      clientDataJSON: Base64Url,
      authenticatorData: Base64Url,
      signature: Base64Url,
      userHandle: Base64Url.optional(),
    }),
    authenticatorAttachment: AuthenticatorAttachment.optional(),
    clientExtensionResults: z.unknown(),
    type: z.literal("public-key"),
  })
  .transform((value): AuthenticationResponseJSON => ({
    id: value.id,
    rawId: value.rawId,
    response: {
      clientDataJSON: value.response.clientDataJSON,
      authenticatorData: value.response.authenticatorData,
      signature: value.response.signature,
      ...(value.response.userHandle === undefined ? {} : { userHandle: value.response.userHandle }),
    },
    clientExtensionResults: {},
    ...(value.authenticatorAttachment === undefined
      ? {}
      : { authenticatorAttachment: value.authenticatorAttachment }),
    type: value.type,
  }));
const RegistrationVerifyBody = z.object({
  challengeId: z.string().min(1),
  response: RegistrationResponse,
});
const LoginVerifyBody = z.object({
  challengeId: z.string().min(1),
  response: AuthenticationResponse,
});

/** Valide le corps JSON avec un schéma Zod : 400 `invalid_input` sinon. */
const jsonBody = <S extends z.ZodType>(schema: S) =>
  validator("json", (value, c) => {
    const parsed = schema.safeParse(value);
    if (!parsed.success) return c.json({ error: "invalid_input" } as const, 400);
    return parsed.data as z.output<S>;
  });

type PendingHousehold = {
  householdName: string;
  memberName: string;
  timeZone: string;
  memberId: string;
};

/** Routes d'authentification et du membre connecté, montées sous `/api` par `src/server/app.ts`. */
export function authRoutes(deps: AuthDeps) {
  const { storage, clock, rpId, origin } = deps;

  return new Hono()
    .get("/instance", (c) => c.json({ hasHousehold: storage.hasHousehold() }))

    .post("/household/register/options", jsonBody(CreateHouseholdInput), async (c) => {
      const input = c.req.valid("json");
      if (storage.hasHousehold()) return c.json({ error: "household_exists" } as const, 409);
      const valid = validateNewHousehold(input);
      if (!valid.ok) return c.json({ error: valid.reason } as const, 400);

      const memberId = crypto.randomUUID();
      const options = await generateRegistrationOptions({
        rpName: RP_NAME,
        rpID: rpId,
        userName: valid.memberName,
        userID: new TextEncoder().encode(memberId),
        attestationType: "none",
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
      });
      const challengeId = crypto.randomUUID();
      const now = clock();
      const pending: PendingHousehold = {
        householdName: valid.householdName,
        memberName: valid.memberName,
        timeZone: valid.timeZone,
        memberId,
      };
      storage.saveChallenge({
        id: challengeId,
        kind: "registration",
        challenge: options.challenge,
        payload: JSON.stringify(pending),
        expiresAt: challengeExpiresAt(now),
        now,
      });
      return c.json({ challengeId, options }, 200);
    })

    .post("/household/register/verify", jsonBody(RegistrationVerifyBody), async (c) => {
      const { challengeId, response } = c.req.valid("json");
      const stored = storage.consumeChallenge(challengeId, "registration", clock());
      if (!stored?.payload) return c.json({ error: "challenge_invalid" } as const, 400);
      const pending = JSON.parse(stored.payload) as PendingHousehold;

      const verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: stored.challenge,
        expectedOrigin: origin,
        expectedRPID: rpId,
        requireUserVerification: true,
      }).catch(() => undefined);
      if (!verification?.verified) return c.json({ error: "registration_failed" } as const, 400);
      const { credential } = verification.registrationInfo;

      const created = createHousehold(storage, clock, pending, {
        memberId: pending.memberId,
        passkey: {
          id: credential.id,
          publicKey: credential.publicKey,
          counter: credential.counter,
          transports: credential.transports ?? [],
          deviceName: deviceName(c.req.header("user-agent")),
        },
      });
      if (!created.ok) {
        return created.reason === "household_exists"
          ? c.json({ error: created.reason } as const, 409)
          : c.json({ error: created.reason } as const, 400);
      }

      setSessionCookie(c, createSession(storage, clock, created.memberId));
      return c.json({ me: requireMe(storage, created.memberId) }, 201);
    })

    .post("/auth/login/options", async (c) => {
      const options = await generateAuthenticationOptions({
        rpID: rpId,
        userVerification: "required",
      });
      const challengeId = crypto.randomUUID();
      const now = clock();
      storage.saveChallenge({
        id: challengeId,
        kind: "authentication",
        challenge: options.challenge,
        expiresAt: challengeExpiresAt(now),
        now,
      });
      return c.json({ challengeId, options }, 200);
    })

    .post("/auth/login/verify", jsonBody(LoginVerifyBody), async (c) => {
      const { challengeId, response } = c.req.valid("json");
      const now = clock();
      const stored = storage.consumeChallenge(challengeId, "authentication", now);
      if (!stored) return c.json({ error: "challenge_invalid" } as const, 401);
      const passkey = storage.findPasskey(response.id);
      if (!passkey) return c.json({ error: "unknown_passkey" } as const, 401);

      const verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: stored.challenge,
        expectedOrigin: origin,
        expectedRPID: rpId,
        requireUserVerification: true,
        credential: {
          id: passkey.id,
          publicKey: passkey.publicKey,
          counter: passkey.counter,
          transports: [...passkey.transports] as never,
        },
      }).catch(() => undefined);
      if (!verification?.verified) return c.json({ error: "authentication_failed" } as const, 401);

      storage.recordPasskeyUse(passkey.id, verification.authenticationInfo.newCounter, now);
      setSessionCookie(c, createSession(storage, clock, passkey.memberId));
      return c.json({ me: requireMe(storage, passkey.memberId) }, 200);
    })

    .post("/auth/logout", (c) => {
      const token = getCookie(c, COOKIE_NAME, "host");
      if (token) storage.deleteSession(sha256Hex(token));
      clearSessionCookie(c);
      return c.body(null, 204);
    })

    .get("/me", (c) => {
      const session = resolveSession(c, deps);
      const me = session ? getMe(storage, session.memberId) : undefined;
      if (!me) return c.json({ error: "unauthorized" } as const, 401);
      return c.json(me, 200);
    });
}

function requireMe(storage: Storage, memberId: string): Me {
  const me = getMe(storage, memberId);
  if (!me) throw new Error(`Membre introuvable : ${memberId}`);
  return me;
}
