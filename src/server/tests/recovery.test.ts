import { expect, test } from "bun:test";
import {
  addMember,
  createTestApp,
  sessionCookieOf,
  signIn,
  signUpAdmin,
  type SoftwareAuthenticator,
  type TestApp,
} from "../../testing";

const idOf = async (t: TestApp, cookie: string) =>
  ((await (await t.send("/api/me", { cookie })).json()) as { member: { id: string } }).member.id;

/** Alex (admin) et Sam (membre) : Sam a perdu ses appareils. */
async function householdWithSam() {
  const t = createTestApp();
  const alex = await signUpAdmin(t);
  const alexId = await idOf(t, alex.cookie);
  const sam = addMember(t, alexId, { name: "Sam", tint: 2 });
  return { t, alex: { ...alex, id: alexId }, sam };
}

const generate = (t: TestApp, cookie: string | undefined, memberId: string) =>
  t.send(`/api/members/${memberId}/recovery-link`, { method: "POST", cookie });

async function recoveryToken(t: TestApp, cookie: string, memberId: string) {
  const res = await generate(t, cookie, memberId);
  if (res.status !== 201) throw new Error(`Lien impossible : ${res.status}`);
  return ((await res.json()) as { token: string }).token;
}

const preview = (t: TestApp, token: string) =>
  t.send("/api/recovery/preview", { method: "POST", json: { token } });

/** La cérémonie complète de récupération avec la passkey de cet appareil. */
async function recover(t: TestApp, authenticator: SoftwareAuthenticator, token: string) {
  const optionsRes = await t.send("/api/recovery/register/options", {
    method: "POST",
    json: { token },
  });
  if (optionsRes.status !== 200) return optionsRes;
  const { challengeId, options } = (await optionsRes.json()) as {
    challengeId: string;
    options: Parameters<SoftwareAuthenticator["register"]>[0];
  };
  const response = await authenticator.register(options);
  return t.send("/api/recovery/register/verify", {
    method: "POST",
    json: { challengeId, response },
  });
}

test("un admin génère un lien de récupération pour un autre membre : un jeton valable 24 h", async () => {
  const { t, alex, sam } = await householdWithSam();

  const res = await generate(t, alex.cookie, sam.memberId);

  expect(res.status).toBe(201);
  expect(await res.json()).toEqual({
    token: expect.stringMatching(/^[\w-]{43}$/),
    expiresAt: "2026-11-25T08:00:00Z",
  });
});

test("le lien de récupération concerne un autre membre, admin compris : jamais soi-même", async () => {
  const { t, alex, sam } = await householdWithSam();
  await t.send(`/api/members/${sam.memberId}`, {
    method: "PATCH",
    cookie: alex.cookie,
    json: { role: "admin" },
  });

  const self = await generate(t, alex.cookie, alex.id);
  const otherAdmin = await generate(t, alex.cookie, sam.memberId);

  expect(self.status).toBe(403);
  expect(await self.json()).toEqual({ error: "forbidden" });
  expect(otherAdmin.status).toBe(201);
});

test("un membre non admin, ou sans session, ne génère aucun lien de récupération", async () => {
  const { t, alex, sam } = await householdWithSam();

  const asMember = await generate(t, sam.cookie, alex.id);
  const anonymous = await generate(t, undefined, sam.memberId);

  expect(asMember.status).toBe(403);
  expect(anonymous.status).toBe(401);
});

test("l'aperçu d'un lien donne le nom du membre, le jeton voyage dans le corps", async () => {
  const { t, alex, sam } = await householdWithSam();
  const token = await recoveryToken(t, alex.cookie, sam.memberId);

  const res = await preview(t, token);

  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ member: { name: "Sam" } });
});

test("un jeton inconnu est refusé en 404 recovery_not_found", async () => {
  const { t } = await householdWithSam();

  const res = await preview(t, "inconnu");

  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: "recovery_not_found" });
});

test("un nouveau lien remplace le précédent, qui devient invalide", async () => {
  const { t, alex, sam } = await householdWithSam();
  const first = await recoveryToken(t, alex.cookie, sam.memberId);
  const second = await recoveryToken(t, alex.cookie, sam.memberId);

  expect((await preview(t, first)).status).toBe(404);
  expect((await preview(t, second)).status).toBe(200);
  const replaced = await recover(t, await t.newAuthenticator(), first);
  expect(replaced.status).toBe(404);
});

test("le lien est valable 24 h pile, puis expiré en 410", async () => {
  const { t, alex, sam } = await householdWithSam();
  const token = await recoveryToken(t, alex.cookie, sam.memberId);

  t.advance({ hours: 24 });
  expect((await preview(t, token)).status).toBe(200);

  t.advance({ nanoseconds: 1 });
  const expired = await preview(t, token);
  expect(expired.status).toBe(410);
  expect(await expired.json()).toEqual({ error: "recovery_expired" });
  expect((await recover(t, await t.newAuthenticator(), token)).status).toBe(410);
});

test("récupérer ajoute une passkey, garde les anciennes, ouvre une session et consomme le lien", async () => {
  const { t, alex, sam } = await householdWithSam();
  const token = await recoveryToken(t, alex.cookie, sam.memberId);
  const device = await t.newAuthenticator();

  const res = await recover(t, device, token);

  expect(res.status).toBe(201);
  const body = (await res.json()) as { me: { member: { id: string; name: string } } };
  expect(body.me.member).toEqual(expect.objectContaining({ id: sam.memberId, name: "Sam" }));
  const cookie = sessionCookieOf(res);
  expect((await t.send("/api/me", { cookie })).status).toBe(200);
  const passkeys = (await (await t.send("/api/me/passkeys", { cookie })).json()) as {
    id: string;
  }[];
  expect(passkeys.map((passkey) => passkey.id)).toContain(sam.passkeyId);
  expect(passkeys.map((passkey) => passkey.id)).toContain(device.credentialId);
  expect(passkeys).toHaveLength(2);
  // La nouvelle passkey sert ensuite à se connecter.
  expect((await signIn(t, device)).status).toBe(200);
});

test("le lien est à usage unique : le réutiliser est refusé en 410 recovery_used", async () => {
  const { t, alex, sam } = await householdWithSam();
  const token = await recoveryToken(t, alex.cookie, sam.memberId);
  await recover(t, await t.newAuthenticator(), token);

  const again = await recover(t, await t.newAuthenticator(), token);
  const shown = await preview(t, token);

  expect(again.status).toBe(410);
  expect(await again.json()).toEqual({ error: "recovery_used" });
  expect(shown.status).toBe(410);
});

test("les options de la passkey de récupération exigent `userVerification`", async () => {
  const { t, alex, sam } = await householdWithSam();
  const token = await recoveryToken(t, alex.cookie, sam.memberId);

  const res = await t.send("/api/recovery/register/options", { method: "POST", json: { token } });

  expect(res.status).toBe(200);
  const { options } = (await res.json()) as {
    options: { authenticatorSelection: { userVerification: string }; user: { name: string } };
  };
  expect(options.authenticatorSelection.userVerification).toBe("required");
  expect(options.user.name).toBe("Sam");
});

test("un challenge de récupération inconnu est refusé en 400", async () => {
  const { t } = await householdWithSam();

  const res = await t.send("/api/recovery/register/verify", {
    method: "POST",
    json: { challengeId: "inconnu", response: {} },
  });

  expect(res.status).toBe(400);
});

test("retirer un membre révoque son lien de récupération", async () => {
  const { t, alex, sam } = await householdWithSam();
  const token = await recoveryToken(t, alex.cookie, sam.memberId);

  await t.send(`/api/members/${sam.memberId}`, { method: "DELETE", cookie: alex.cookie });

  expect((await preview(t, token)).status).toBe(404);
  expect((await recover(t, await t.newAuthenticator(), token)).status).toBe(404);
});

type Begun = {
  challengeId: string;
  options: Parameters<SoftwareAuthenticator["register"]>[0];
};

async function begin(t: TestApp, path: string, json: unknown) {
  const res = await t.send(path, { method: "POST", json });
  expect(res.status).toBe(200);
  return (await res.json()) as Begun;
}

test("le challenge d'une autre cérémonie d'enregistrement ne sert pas à récupérer : 400 challenge_invalid", async () => {
  const t = createTestApp();
  const alex = await signUpAdmin(t);
  const sam = addMember(t, await idOf(t, alex.cookie), { name: "Sam", tint: 2 });
  const token = await recoveryToken(t, alex.cookie, sam.memberId);
  const invitation = (await (
    await t.send("/api/invitations", { method: "POST", cookie: alex.cookie, json: {} })
  ).json()) as { token: string };
  const device = await t.newAuthenticator();
  const joining = await begin(t, "/api/join/register/options", {
    token: invitation.token,
    name: "Léa",
  });

  const res = await t.send("/api/recovery/register/verify", {
    method: "POST",
    json: { challengeId: joining.challengeId, response: await device.register(joining.options) },
  });

  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "challenge_invalid" });
  expect((await preview(t, token)).status).toBe(200);
});

test("le challenge d'une récupération ne sert ni à rejoindre ni à créer un foyer : 400, sans erreur serveur", async () => {
  const { t, alex, sam } = await householdWithSam();
  const token = await recoveryToken(t, alex.cookie, sam.memberId);
  const device = await t.newAuthenticator();
  const recovering = await begin(t, "/api/recovery/register/options", { token });
  const response = await device.register(recovering.options);

  for (const path of ["/api/join/register/verify", "/api/household/register/verify"]) {
    const res = await t.send(path, {
      method: "POST",
      json: { challengeId: recovering.challengeId, response },
    });
    expect(res.status).toBe(400);
  }
  expect((await recover(t, device, token)).status).toBe(201);
});

test("le challenge de récupération ne garde pas le jeton en clair", async () => {
  const { t, alex, sam } = await householdWithSam();
  const token = await recoveryToken(t, alex.cookie, sam.memberId);

  const { challengeId } = await begin(t, "/api/recovery/register/options", { token });

  const stored = t.storage.consumeChallenge(challengeId, "recovery", t.clock());
  expect(stored?.payload).toBeDefined();
  expect(stored?.payload).not.toContain(token);
});
