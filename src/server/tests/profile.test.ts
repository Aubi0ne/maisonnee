import { expect, test } from "bun:test";
import {
  addMember,
  createTestApp,
  sessionCookieOf,
  signIn,
  signUp,
  type SoftwareAuthenticator,
  type TestApp,
} from "../../testing";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";

type MeBody = {
  member: { id: string; name: string; tint: number; avatar: unknown; theme: string };
  availableTints: number[];
};

type PasskeyBody = {
  id: string;
  deviceName: string;
  createdAt: string;
  lastUsedAt: string | null;
  createdAgoSeconds: number;
  lastUsedAgoSeconds: number | null;
};

/** Alex vient de créer le foyer depuis son iPhone ; Sam (teinte 2) est un second membre. */
async function household() {
  const t = createTestApp();
  const authenticator = await t.newAuthenticator();
  const res = await signUp(t, authenticator, { userAgent: IPHONE });
  const cookie = sessionCookieOf(res) ?? "";
  const alexId = ((await res.json()) as { me: MeBody }).me.member.id;
  const sam = addMember(t, alexId, { name: "Sam", tint: 2 });
  return { t, authenticator, cookie, alexId, sam };
}

const patch = (t: TestApp, cookie: string, json: unknown) =>
  t.send("/api/me", { method: "PATCH", json, cookie });
const getMe = async (t: TestApp, cookie: string) =>
  (await (await t.send("/api/me", { cookie })).json()) as MeBody;
const listPasskeys = async (t: TestApp, cookie: string) =>
  (await (await t.send("/api/me/passkeys", { cookie })).json()) as PasskeyBody[];

/** Ajoute `authenticator` comme nouvelle passkey du membre connecté (parcours complet). */
async function addPasskey(
  t: TestApp,
  cookie: string,
  authenticator: SoftwareAuthenticator,
  userAgent?: string,
) {
  const optionsRes = await t.send("/api/me/passkeys/options", { method: "POST", json: {}, cookie });
  const { challengeId, options } = (await optionsRes.json()) as {
    challengeId: string;
    options: Parameters<SoftwareAuthenticator["register"]>[0];
  };
  const response = await authenticator.register(options);
  return t.send("/api/me/passkeys/verify", {
    method: "POST",
    json: { challengeId, response },
    cookie,
    ...(userAgent ? { userAgent } : {}),
  });
}

test("renommer son profil se voit aussitôt dans /api/me, nom rogné", async () => {
  const { t, cookie } = await household();

  const res = await patch(t, cookie, { name: "  Alexandre " });

  expect(res.status).toBe(200);
  expect((await getMe(t, cookie)).member.name).toBe("Alexandre");
});

test("un nom vide ou de plus de 30 caractères est refusé en 400", async () => {
  const { t, cookie } = await household();

  for (const name of ["   ", "a".repeat(31)]) {
    const res = await patch(t, cookie, { name });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_member_name" });
  }
  expect((await getMe(t, cookie)).member.name).toBe("Alex");
});

test("le nom d'un autre membre actif est refusé en 409, sans distinguer majuscules et minuscules", async () => {
  const { t, cookie } = await household();

  const res = await patch(t, cookie, { name: "sAM" });

  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "name_taken" });
  expect((await getMe(t, cookie)).member.name).toBe("Alex");
});

test("on peut changer la casse de son propre nom", async () => {
  const { t, cookie } = await household();

  expect((await patch(t, cookie, { name: "ALEX" })).status).toBe(200);
  expect((await getMe(t, cookie)).member.name).toBe("ALEX");
});

test("l'avatar passe d'initiales à un emoji de la grille et inversement", async () => {
  const { t, cookie } = await household();

  expect((await patch(t, cookie, { avatar: { kind: "emoji", emoji: "🦊" } })).status).toBe(200);
  expect((await getMe(t, cookie)).member.avatar).toEqual({ kind: "emoji", emoji: "🦊" });

  expect((await patch(t, cookie, { avatar: { kind: "initials" } })).status).toBe(200);
  expect((await getMe(t, cookie)).member.avatar).toEqual({ kind: "initials" });
});

test("un emoji hors de la grille, une teinte hors 1-8 ou un champ inconnu sont refusés en 400", async () => {
  const { t, cookie } = await household();

  for (const body of [
    { avatar: { kind: "emoji", emoji: "💩" } },
    { tint: 9 },
    { theme: "sepia" },
    { role: "admin" },
  ]) {
    const res = await patch(t, cookie, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_input" });
  }
});

test("le sélecteur de teinte ne propose que la teinte actuelle et les teintes libres", async () => {
  const { t, cookie } = await household();

  expect((await getMe(t, cookie)).availableTints).toEqual([1, 3, 4, 5, 6, 7, 8]);
});

test("choisir une teinte libre la change ; la libérée redevient disponible", async () => {
  const { t, cookie } = await household();

  expect((await patch(t, cookie, { tint: 5 })).status).toBe(200);

  const me = await getMe(t, cookie);
  expect(me.member.tint).toBe(5);
  expect(me.availableTints).toEqual([1, 3, 4, 5, 6, 7, 8]);
});

test("la teinte d'un autre membre est refusée en 409 tint_taken", async () => {
  const { t, cookie } = await household();

  const res = await patch(t, cookie, { tint: 2 });

  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "tint_taken" });
  expect((await getMe(t, cookie)).member.tint).toBe(1);
});

test("deux membres ne peuvent pas prendre la même teinte, même en se suivant de près", async () => {
  const { t, cookie, sam } = await household();

  const results = await Promise.all([
    patch(t, cookie, { tint: 6 }),
    patch(t, sam.cookie, { tint: 6 }),
  ]);

  expect(results.map((res) => res.status).toSorted()).toEqual([200, 409]);
});

test("le thème est enregistré sur le membre ; « auto » par défaut", async () => {
  const { t, cookie, authenticator } = await household();
  expect((await getMe(t, cookie)).member.theme).toBe("auto");

  expect((await patch(t, cookie, { theme: "dark" })).status).toBe(200);

  // Le thème suit le membre : il se retrouve sur une nouvelle session (autre appareil).
  const fresh = sessionCookieOf(await signIn(t, authenticator)) ?? "";
  expect((await getMe(t, fresh)).member.theme).toBe("dark");
});

test("modifier le profil sans session est refusé en 401, depuis une autre origine en 403", async () => {
  const { t, cookie } = await household();

  expect((await t.send("/api/me", { method: "PATCH", json: { theme: "dark" } })).status).toBe(401);
  const foreign = await t.send("/api/me", {
    method: "PATCH",
    json: { theme: "dark" },
    cookie,
    origin: "https://evil.example",
  });
  expect(foreign.status).toBe(403);
});

test("la liste des passkeys donne l'appareil, la date d'ajout et le dernier usage", async () => {
  const { t, cookie, authenticator } = await household();

  const before = await listPasskeys(t, cookie);
  expect(before).toEqual([
    {
      id: authenticator.credentialId,
      deviceName: "iPhone · Safari",
      createdAt: "2026-11-24T08:00:00Z",
      lastUsedAt: null,
      createdAgoSeconds: 0,
      lastUsedAgoSeconds: null,
    },
  ]);

  t.advance({ hours: 2 });
  await signIn(t, authenticator);
  t.advance({ minutes: 5 });
  const [after] = await listPasskeys(t, cookie);
  expect(after?.lastUsedAt).toBe("2026-11-24T10:00:00Z");
  expect(after?.createdAgoSeconds).toBe(2 * 3600 + 300);
  expect(after?.lastUsedAgoSeconds).toBe(300);
});

test("on ne voit que ses propres passkeys", async () => {
  const { t, cookie, sam } = await household();

  expect((await listPasskeys(t, sam.cookie)).map((p) => p.id)).toEqual([sam.passkeyId]);
  expect((await listPasskeys(t, cookie)).map((p) => p.id)).not.toContain(sam.passkeyId);
});

test("les options d'ajout exigent `userVerification` et excluent les passkeys existantes", async () => {
  const { t, cookie, authenticator } = await household();

  const res = await t.send("/api/me/passkeys/options", { method: "POST", json: {}, cookie });

  expect(res.status).toBe(200);
  const { options } = (await res.json()) as {
    options: {
      excludeCredentials: { id: string }[];
      authenticatorSelection: { userVerification: string; residentKey: string };
    };
  };
  expect(options.excludeCredentials.map((c) => c.id)).toEqual([authenticator.credentialId]);
  expect(options.authenticatorSelection.userVerification).toBe("required");
  expect(options.authenticatorSelection.residentKey).toBe("required");
});

test("ajouter une passkey sur un autre appareil l'ajoute à la liste, et elle permet de se connecter", async () => {
  const { t, cookie } = await household();
  const second = await t.newAuthenticator();

  const res = await addPasskey(t, cookie, second, ANDROID);

  expect(res.status).toBe(201);
  const passkeys = await listPasskeys(t, cookie);
  expect(passkeys.map((p) => p.deviceName)).toEqual(["iPhone · Safari", "Android · Chrome"]);
  const signedIn = await signIn(t, second);
  expect(signedIn.status).toBe(200);
  expect((await getMe(t, sessionCookieOf(signedIn) ?? "")).member.name).toBe("Alex");
});

test("ajouter sans session est refusé en 401, et un challenge inconnu en 400", async () => {
  const { t, cookie } = await household();
  const second = await t.newAuthenticator();

  expect((await t.send("/api/me/passkeys/options", { method: "POST", json: {} })).status).toBe(401);
  const response = await second.register(
    (
      (await (
        await t.send("/api/me/passkeys/options", { method: "POST", json: {}, cookie })
      ).json()) as { options: Parameters<SoftwareAuthenticator["register"]>[0] }
    ).options,
  );
  const forged = await t.send("/api/me/passkeys/verify", {
    method: "POST",
    json: { challengeId: "inconnu", response },
    cookie,
  });
  expect(forged.status).toBe(400);
  expect(await listPasskeys(t, cookie)).toHaveLength(1);
});

test("le challenge d'ajout d'un membre ne sert pas à un autre membre", async () => {
  const { t, cookie, sam } = await household();
  const optionsRes = await t.send("/api/me/passkeys/options", { method: "POST", json: {}, cookie });
  const { challengeId, options } = (await optionsRes.json()) as {
    challengeId: string;
    options: Parameters<SoftwareAuthenticator["register"]>[0];
  };
  const response = await (await t.newAuthenticator()).register(options);

  const res = await t.send("/api/me/passkeys/verify", {
    method: "POST",
    json: { challengeId, response },
    cookie: sam.cookie,
  });

  expect(res.status).toBe(400);
});

test("supprimer une passkey quand il en reste une autre la retire, et elle ne permet plus de se connecter", async () => {
  const { t, cookie, authenticator } = await household();
  const second = await t.newAuthenticator();
  await addPasskey(t, cookie, second);

  const res = await t.send(`/api/me/passkeys/${authenticator.credentialId}`, {
    method: "DELETE",
    cookie,
  });

  expect(res.status).toBe(204);
  expect((await listPasskeys(t, cookie)).map((p) => p.id)).toEqual([second.credentialId]);
  expect((await signIn(t, authenticator)).status).toBe(401);
});

test("la dernière passkey ne peut pas être supprimée : 409 last_passkey", async () => {
  const { t, cookie, authenticator } = await household();

  const res = await t.send(`/api/me/passkeys/${authenticator.credentialId}`, {
    method: "DELETE",
    cookie,
  });

  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "last_passkey" });
  expect(await listPasskeys(t, cookie)).toHaveLength(1);
});

test("on ne supprime que ses propres passkeys : 404 pour celle d'un autre membre ou inconnue", async () => {
  const { t, cookie, sam } = await household();
  await addPasskey(t, cookie, await t.newAuthenticator());

  for (const id of [sam.passkeyId, "inconnue"]) {
    const res = await t.send(`/api/me/passkeys/${id}`, { method: "DELETE", cookie });
    expect(res.status).toBe(404);
  }
  expect((await listPasskeys(t, sam.cookie)).map((p) => p.id)).toEqual([sam.passkeyId]);
});

test("supprimer une passkey sans session est refusé en 401", async () => {
  const { t, authenticator } = await household();

  const res = await t.send(`/api/me/passkeys/${authenticator.credentialId}`, { method: "DELETE" });

  expect(res.status).toBe(401);
});

test("ajouter deux fois la même passkey est refusé en 409 sans doublon", async () => {
  const { t, cookie } = await household();
  const second = await t.newAuthenticator();
  expect((await addPasskey(t, cookie, second)).status).toBe(201);

  const again = await addPasskey(t, cookie, second);

  expect(again.status).toBe(409);
  expect(await again.json()).toEqual({ error: "passkey_exists" });
  expect(await listPasskeys(t, cookie)).toHaveLength(2);
});
