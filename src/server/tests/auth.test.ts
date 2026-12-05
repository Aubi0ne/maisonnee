import { expect, test } from "bun:test";
import { createTestApp, MARTIN, sessionCookieOf, signIn, signUp } from "../../testing";

const COOKIE_ATTRIBUTES = ["Path=/", "HttpOnly", "Secure", "SameSite=Lax", `Max-Age=${30 * 86400}`];

async function createdHousehold() {
  const t = createTestApp();
  const authenticator = await t.newAuthenticator();
  const res = await signUp(t, authenticator);
  return { t, authenticator, res, cookie: sessionCookieOf(res) };
}

test("GET /api/instance dit si l'instance est vide", async () => {
  const t = createTestApp();
  expect(await (await t.send("/api/instance")).json()).toEqual({ hasHousehold: false });

  await signUp(t, await t.newAuthenticator());

  expect(await (await t.send("/api/instance")).json()).toEqual({ hasHousehold: true });
});

test("créer le foyer connecte son créateur, admin teinte 1, avec la passkey enregistrée", async () => {
  const { t, res, cookie } = await createdHousehold();

  expect(res.status).toBe(201);
  expect(cookie).toBeDefined();
  const me = await t.send("/api/me", { cookie });
  expect(me.status).toBe(200);
  expect(await me.json()).toEqual({
    member: {
      id: expect.any(String),
      name: "Alex",
      role: "admin",
      tint: 1,
      avatar: { kind: "initials" },
      theme: "auto",
    },
    household: {
      name: "La maison des Martin",
      timeZone: "Europe/Paris",
      quietHours: { startHour: 21, endHour: 8 },
      validationRule: "any_other_member",
    },
    availableTints: [1, 2, 3, 4, 5, 6, 7, 8],
  });
});

test("le cookie de session est __Host-session, httpOnly, Secure, SameSite=Lax, sans Domain, 30 jours", async () => {
  const { res } = await createdHousehold();

  const header = res.headers.getSetCookie().find((c) => c.startsWith("__Host-session="));

  expect(header).toBeDefined();
  const attributes = (header ?? "").split(";").map((part) => part.trim());
  for (const expected of COOKIE_ATTRIBUTES) expect(attributes).toContain(expected);
  expect(attributes.some((part) => part.toLowerCase().startsWith("domain"))).toBe(false);
});

test("un nom de membre ou de foyer invalide est refusé en 400 sans rien créer", async () => {
  const t = createTestApp();
  const authenticator = await t.newAuthenticator();

  const res = await signUp(t, authenticator, { input: { ...MARTIN, memberName: "   " } });

  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "invalid_member_name" });
  expect(t.storage.hasHousehold()).toBe(false);
});

test("une seconde création de foyer est refusée en 409", async () => {
  const { t } = await createdHousehold();

  const res = await signUp(t, await t.newAuthenticator(), {
    input: { ...MARTIN, householdName: "Autre" },
  });

  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "household_exists" });
});

test("deux créations concurrentes : une seule réussit, l'autre reçoit 409", async () => {
  const t = createTestApp();
  const [a, b] = await Promise.all([t.newAuthenticator(), t.newAuthenticator()]);

  const results = await Promise.all([signUp(t, a), signUp(t, b)]);

  expect(results.map((res) => res.status).toSorted()).toEqual([201, 409]);
});

test("se connecter sans identifiant avec sa passkey ouvre une session", async () => {
  const { t, authenticator } = await createdHousehold();

  const res = await signIn(t, authenticator);

  expect(res.status).toBe(200);
  const me = await t.send("/api/me", { cookie: sessionCookieOf(res) });
  expect(((await me.json()) as { member: { name: string } }).member.name).toBe("Alex");
});

test("une passkey inconnue est refusée en 401", async () => {
  const { t } = await createdHousehold();
  const stranger = await t.newAuthenticator();

  const res = await signIn(t, stranger);

  expect(res.status).toBe(401);
  expect(sessionCookieOf(res)).toBeUndefined();
});

test("un challenge de connexion ne sert qu'une fois", async () => {
  const { t, authenticator } = await createdHousehold();
  const { challengeId, options } = (await (
    await t.send("/api/auth/login/options", { method: "POST", json: {} })
  ).json()) as { challengeId: string; options: Parameters<typeof authenticator.authenticate>[0] };
  const response = await authenticator.authenticate(options);
  const attempt = () =>
    t.send("/api/auth/login/verify", { method: "POST", json: { challengeId, response } });

  expect((await attempt()).status).toBe(200);
  expect((await attempt()).status).toBe(401);
});

test("un challenge expire au bout de 5 minutes", async () => {
  const { t, authenticator } = await createdHousehold();
  const { challengeId, options } = (await (
    await t.send("/api/auth/login/options", { method: "POST", json: {} })
  ).json()) as { challengeId: string; options: Parameters<typeof authenticator.authenticate>[0] };
  const response = await authenticator.authenticate(options);

  t.advance({ minutes: 5 });
  const res = await t.send("/api/auth/login/verify", {
    method: "POST",
    json: { challengeId, response },
  });

  expect(res.status).toBe(401);
});

test("une réponse WebAuthn mal formée est refusée en 400 avant de toucher au challenge", async () => {
  const t = createTestApp();
  const malformed: readonly (readonly [string, unknown])[] = [
    ["/api/household/register/verify", { challengeId: "inconnu", response: {} }],
    [
      "/api/household/register/verify",
      {
        challengeId: "inconnu",
        response: {
          id: "id",
          rawId: "id",
          clientExtensionResults: {},
          type: "public-key",
          response: { clientDataJSON: "e30" },
        },
      },
    ],
    ["/api/auth/login/verify", { challengeId: "inconnu", response: { id: "id" } }],
    [
      "/api/auth/login/verify",
      {
        challengeId: "inconnu",
        response: {
          id: "id",
          rawId: "id",
          clientExtensionResults: {},
          type: "bogus",
          response: { clientDataJSON: "e30", authenticatorData: "e30", signature: "e30" },
        },
      },
    ],
  ];

  for (const [path, json] of malformed) {
    const res = await t.send(path, { method: "POST", json });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_input" });
  }
});

test("une réponse WebAuthn bien formée mais sans challenge reste une erreur de challenge", async () => {
  const t = createTestApp();
  const registration = {
    id: "id",
    rawId: "id",
    clientExtensionResults: {},
    type: "public-key",
    response: { clientDataJSON: "e30", attestationObject: "e30" },
  };
  const authentication = {
    id: "id",
    rawId: "id",
    clientExtensionResults: {},
    type: "public-key",
    response: { clientDataJSON: "e30", authenticatorData: "e30", signature: "e30" },
  };

  const reg = await t.send("/api/household/register/verify", {
    method: "POST",
    json: { challengeId: "inconnu", response: registration },
  });
  expect(reg.status).toBe(400);
  expect(await reg.json()).toEqual({ error: "challenge_invalid" });

  const login = await t.send("/api/auth/login/verify", {
    method: "POST",
    json: { challengeId: "inconnu", response: authentication },
  });
  expect(login.status).toBe(401);
  expect(await login.json()).toEqual({ error: "challenge_invalid" });
});

test("les options exigent une passkey découvrable avec vérification de la personne", async () => {
  const t = createTestApp();

  const registration = (await (
    await t.send("/api/household/register/options", { method: "POST", json: MARTIN })
  ).json()) as { options: { authenticatorSelection: unknown } };
  const login = (await (
    await t.send("/api/auth/login/options", { method: "POST", json: {} })
  ).json()) as { options: { userVerification: string } };

  expect(registration.options.authenticatorSelection).toMatchObject({
    residentKey: "required",
    userVerification: "required",
  });
  expect(login.options.userVerification).toBe("required");
});

test("la passkey enregistre le nom de l'appareil déduit de l'user-agent", async () => {
  const t = createTestApp();
  const authenticator = await t.newAuthenticator();

  await signUp(t, authenticator, {
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  });

  expect(t.storage.findPasskey(authenticator.credentialId)).toMatchObject({
    deviceName: "iPhone · Safari",
    counter: 0,
    transports: ["internal"],
  });
});

test("une session absente, inconnue ou expirée donne 401", async () => {
  const { t, cookie } = await createdHousehold();

  expect((await t.send("/api/me")).status).toBe(401);
  expect((await t.send("/api/me", { cookie: "__Host-session=inconnu" })).status).toBe(401);
  t.advance({ hours: 30 * 24 });
  expect((await t.send("/api/me", { cookie })).status).toBe(401);
});

test("la session est prolongée au plus une fois par 24 h d'usage", async () => {
  const { t, cookie } = await createdHousehold();
  const extended = async () => sessionCookieOf(await t.send("/api/me", { cookie })) !== undefined;

  t.advance({ hours: 23 });
  expect(await extended()).toBe(false);
  t.advance({ hours: 2 });
  expect(await extended()).toBe(true);
  t.advance({ hours: 2 });
  expect(await extended()).toBe(false);
  // 30 j après la création serait la fin d'une session non prolongée : elle vit toujours.
  t.advance({ hours: 29 * 24 });
  expect((await t.send("/api/me", { cookie })).status).toBe(200);
});

test("se déconnecter supprime uniquement la session courante et efface le cookie", async () => {
  const { t, authenticator, cookie } = await createdHousehold();
  const otherDevice = sessionCookieOf(await signIn(t, authenticator));

  const res = await t.send("/api/auth/logout", { method: "POST", cookie });

  expect(res.status).toBe(204);
  const cleared = res.headers.getSetCookie().find((c) => c.startsWith("__Host-session="));
  expect(cleared).toContain("Max-Age=0");
  expect((await t.send("/api/me", { cookie })).status).toBe(401);
  expect((await t.send("/api/me", { cookie: otherDevice })).status).toBe(200);
});

test("une mutation venant d'une autre origine est refusée en 403", async () => {
  const { t, cookie } = await createdHousehold();

  const foreign = await t.send("/api/auth/logout", {
    method: "POST",
    cookie,
    origin: "https://evil.example",
  });
  const missing = await t.send("/api/auth/logout", { method: "POST", cookie, origin: null });

  expect(foreign.status).toBe(403);
  expect(missing.status).toBe(403);
  expect((await t.send("/api/me", { cookie })).status).toBe(200);
});
