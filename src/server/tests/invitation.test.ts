import { expect, test } from "bun:test";
import {
  createInvitation,
  createTestApp,
  inviteToken,
  joinWithPasskey,
  joinAsMember,
  sessionCookieOf,
  signIn,
  signUpAdmin,
} from "../../testing";

type InvitationList = {
  invitations: {
    id: string;
    label: string | null;
    createdAt: string;
    expiresAt: string;
    expiresInDays: number;
  }[];
  full: boolean;
};

const listInvitations = async (t: Parameters<typeof signUpAdmin>[0], cookie: string) =>
  (await (await t.send("/api/invitations", { cookie })).json()) as InvitationList;

test("un admin crée une invitation : un lien à usage unique, valable 7 jours", async () => {
  const t = createTestApp();
  const { cookie } = await signUpAdmin(t);

  const res = await createInvitation(t, cookie, "  Camille ");

  expect(res.status).toBe(201);
  const body = (await res.json()) as {
    token: string;
    invitation: {
      id: string;
      label: string;
      createdAt: string;
      expiresAt: string;
      expiresInDays: number;
    };
  };
  expect(body.token.length).toBeGreaterThanOrEqual(43);
  expect(body.invitation).toEqual({
    id: expect.any(String),
    label: "Camille",
    createdAt: "2026-11-24T08:00:00Z",
    expiresAt: "2026-12-01T08:00:00Z",
    expiresInDays: 7,
  });
});

test("la liste des invitations en attente ne montre jamais le jeton, même à un membre", async () => {
  const t = createTestApp();
  const { cookie } = await signUpAdmin(t);
  const { token } = await inviteToken(t, cookie, "Camille");
  const member = await joinAsMember(t, {
    token: (await inviteToken(t, cookie)).token,
    name: "Sam",
  });

  const asMember = await t.send("/api/invitations", { cookie: member.cookie });

  expect(asMember.status).toBe(200);
  const text = await asMember.text();
  expect(text).not.toContain(token);
  expect(JSON.parse(text)).toEqual({
    invitations: [
      {
        id: expect.any(String),
        label: "Camille",
        createdAt: "2026-11-24T08:00:00Z",
        expiresAt: "2026-12-01T08:00:00Z",
        expiresInDays: 7,
      },
    ],
    full: false,
  });
});

test("sans session, inviter ou lister est refusé en 401", async () => {
  const t = createTestApp();
  await signUpAdmin(t);

  expect((await createInvitation(t, undefined)).status).toBe(401);
  expect((await t.send("/api/invitations")).status).toBe(401);
  expect((await t.send("/api/household")).status).toBe(401);
});

test("un membre qui n'est pas admin reçoit 403 en créant ou en révoquant une invitation", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const { id } = await inviteToken(t, admin.cookie, "Camille");
  const sam = await joinAsMember(t, {
    token: (await inviteToken(t, admin.cookie)).token,
    name: "Sam",
  });

  const created = await createInvitation(t, sam.cookie, "Léa");
  const revoked = await t.send(`/api/invitations/${id}/revoke`, {
    method: "POST",
    cookie: sam.cookie,
  });

  expect(created.status).toBe(403);
  expect(await created.json()).toEqual({ error: "forbidden" });
  expect(revoked.status).toBe(403);
  expect((await listInvitations(t, admin.cookie)).invitations).toHaveLength(1);
});

test("un « Pour qui ? » de plus de 30 caractères est refusé en 400", async () => {
  const t = createTestApp();
  const { cookie } = await signUpAdmin(t);

  const res = await createInvitation(t, cookie, "a".repeat(31));

  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "invalid_label" });
});

test("rejoindre crée un membre, teinte libre la plus basse, avec son emoji, et ouvre sa session", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const { token } = await inviteToken(t, admin.cookie, "Sam");

  const sam = await joinAsMember(t, { token, name: "Sam", emoji: "🐼" });
  const lea = await joinAsMember(t, {
    token: (await inviteToken(t, admin.cookie)).token,
    name: "Léa",
  });

  const me = await t.send("/api/me", { cookie: sam.cookie });
  expect(await me.json()).toEqual({
    member: {
      id: expect.any(String),
      name: "Sam",
      role: "member",
      tint: 2,
      avatar: { kind: "emoji", emoji: "🐼" },
      theme: "auto",
    },
    household: {
      name: "La maison des Martin",
      timeZone: "Europe/Paris",
      quietHours: { startHour: 21, endHour: 8 },
      validationRule: "any_other_member",
    },
    // Alex a la 1, Léa la 3 : Sam garde la sienne et voit les libres.
    availableTints: [2, 4, 5, 6, 7, 8],
  });
  const members = (await (await t.send("/api/household", { cookie: admin.cookie })).json()) as {
    members: { name: string; role: string; tint: number; avatar: unknown }[];
  };
  expect(members.members).toEqual([
    expect.objectContaining({ name: "Alex", role: "admin", tint: 1, avatar: { kind: "initials" } }),
    expect.objectContaining({ name: "Sam", role: "member", tint: 2 }),
    expect.objectContaining({ name: "Léa", role: "member", tint: 3, avatar: { kind: "initials" } }),
  ]);
  expect(lea.cookie).toBeDefined();
});

test("le nouveau membre se reconnecte ensuite avec sa propre passkey", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const sam = await joinAsMember(t, {
    token: (await inviteToken(t, admin.cookie)).token,
    name: "Sam",
  });

  const res = await signIn(t, sam.authenticator);

  expect(res.status).toBe(200);
  const me = await t.send("/api/me", { cookie: sessionCookieOf(res) });
  expect(((await me.json()) as { member: { name: string } }).member.name).toBe("Sam");
});

test("l'invitation utilisée sort de la liste des invitations en attente et ne sert plus", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const { token } = await inviteToken(t, admin.cookie, "Sam");
  await joinAsMember(t, { token, name: "Sam" });

  const again = await joinWithPasskey(t, await t.newAuthenticator(), { token, name: "Autre" });

  expect((await listInvitations(t, admin.cookie)).invitations).toEqual([]);
  expect(again.status).toBe(410);
  expect(await again.json()).toEqual({ error: "invitation_used" });
});

test("l'aperçu d'une invitation donne le foyer, qui invite et le « Pour qui ? »", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const { token } = await inviteToken(t, admin.cookie, "Camille");

  const res = await t.send("/api/join/preview", { method: "POST", json: { token } });

  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({
    household: { name: "La maison des Martin" },
    invitedBy: { name: "Alex" },
    label: "Camille",
  });
});

test("un jeton inconnu est refusé en 404, sans rien révéler", async () => {
  const t = createTestApp();
  await signUpAdmin(t);

  const preview = await t.send("/api/join/preview", { method: "POST", json: { token: "nope" } });
  const joined = await joinWithPasskey(t, await t.newAuthenticator(), {
    token: "nope",
    name: "Sam",
  });

  expect(preview.status).toBe(404);
  expect(await preview.json()).toEqual({ error: "invitation_not_found" });
  expect(joined.status).toBe(404);
});

test("une invitation reste valable 7 jours pile, puis expire (410)", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const { token } = await inviteToken(t, admin.cookie, "Sam");
  const preview = () => t.send("/api/join/preview", { method: "POST", json: { token } });

  t.advance({ hours: 7 * 24 });
  expect((await preview()).status).toBe(200);
  t.advance({ nanoseconds: 1 });

  const res = await preview();
  expect(res.status).toBe(410);
  expect(await res.json()).toEqual({ error: "invitation_expired" });
  const joined = await joinWithPasskey(t, await t.newAuthenticator(), { token, name: "Sam" });
  expect(joined.status).toBe(410);
  expect((await listInvitations(t, admin.cookie)).invitations).toEqual([]);
});

test("une invitation révoquée n'est plus listée et ne sert plus (410)", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const { token, id } = await inviteToken(t, admin.cookie, "Sam");

  const revoked = await t.send(`/api/invitations/${id}/revoke`, {
    method: "POST",
    cookie: admin.cookie,
  });

  expect(revoked.status).toBe(204);
  expect((await listInvitations(t, admin.cookie)).invitations).toEqual([]);
  const joined = await joinWithPasskey(t, await t.newAuthenticator(), { token, name: "Sam" });
  expect(joined.status).toBe(410);
  expect(await joined.json()).toEqual({ error: "invitation_revoked" });
});

test("révoquer une invitation inconnue donne 404, une déjà révoquée 409", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const { id } = await inviteToken(t, admin.cookie);
  const revoke = (target: string) =>
    t.send(`/api/invitations/${target}/revoke`, { method: "POST", cookie: admin.cookie });

  expect((await revoke("inconnue")).status).toBe(404);
  expect((await revoke(id)).status).toBe(204);
  const again = await revoke(id);
  expect(again.status).toBe(409);
  expect(await again.json()).toEqual({ error: "invitation_not_pending" });
});

test("deux usages concurrents d'une même invitation : un seul réussit", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const { token } = await inviteToken(t, admin.cookie, "Sam");
  const [a, b] = await Promise.all([t.newAuthenticator(), t.newAuthenticator()]);

  const results = await Promise.all([
    joinWithPasskey(t, a, { token, name: "Sam" }),
    joinWithPasskey(t, b, { token, name: "Samuel" }),
  ]);

  expect(results.map((res) => res.status).toSorted()).toEqual([201, 410]);
  const members = (await (await t.send("/api/household", { cookie: admin.cookie })).json()) as {
    members: unknown[];
  };
  expect(members.members).toHaveLength(2);
});

test("un nom déjà pris par un membre actif est refusé en 409, sans distinguer la casse", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const { token } = await inviteToken(t, admin.cookie);

  const res = await joinWithPasskey(t, await t.newAuthenticator(), { token, name: " alex " });

  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "name_taken" });
  const retry = await joinWithPasskey(t, await t.newAuthenticator(), { token, name: "Alexandre" });
  expect(retry.status).toBe(201);
});

test("un nom vide ou un emoji hors de la grille est refusé en 400", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const { token } = await inviteToken(t, admin.cookie);

  const empty = await joinWithPasskey(t, await t.newAuthenticator(), { token, name: "  " });
  const odd = await joinWithPasskey(t, await t.newAuthenticator(), {
    token,
    name: "Sam",
    emoji: "🚗",
  });

  expect(empty.status).toBe(400);
  expect(await empty.json()).toEqual({ error: "invalid_member_name" });
  expect(odd.status).toBe(400);
  expect(await odd.json()).toEqual({ error: "invalid_avatar" });
});

test("membres actifs + invitations en attente ne dépassent jamais 8 : la 8e place prise, 409", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const ids: string[] = [];
  for (let i = 0; i < 7; i += 1) ids.push((await inviteToken(t, admin.cookie, `Invité ${i}`)).id);

  const refused = await createInvitation(t, admin.cookie, "De trop");

  expect(refused.status).toBe(409);
  expect(await refused.json()).toEqual({ error: "household_full" });
  expect((await listInvitations(t, admin.cookie)).full).toBe(true);

  // Révoquer libère une place.
  await t.send(`/api/invitations/${ids[0]}/revoke`, { method: "POST", cookie: admin.cookie });
  expect((await listInvitations(t, admin.cookie)).full).toBe(false);
  expect((await createInvitation(t, admin.cookie, "Enfin")).status).toBe(201);
});

test("une invitation expirée libère sa place", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  for (let i = 0; i < 7; i += 1) await inviteToken(t, admin.cookie);
  expect((await createInvitation(t, admin.cookie)).status).toBe(409);

  t.advance({ hours: 7 * 24, seconds: 1 });

  expect((await createInvitation(t, admin.cookie)).status).toBe(201);
});

test("rejoindre ne change pas le décompte : l'invitation devient un membre", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const tokens: string[] = [];
  for (let i = 0; i < 7; i += 1) tokens.push((await inviteToken(t, admin.cookie)).token);

  for (const [i, token] of tokens.entries()) await joinAsMember(t, { token, name: `Membre ${i}` });

  const members = (await (await t.send("/api/household", { cookie: admin.cookie })).json()) as {
    members: { tint: number }[];
  };
  expect(members.members.map((m) => m.tint)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect((await createInvitation(t, admin.cookie)).status).toBe(409);
});

test("un invité n'est jamais admin, même si son lien vient d'un admin", async () => {
  const t = createTestApp();
  const admin = await signUpAdmin(t);
  const sam = await joinAsMember(t, {
    token: (await inviteToken(t, admin.cookie)).token,
    name: "Sam",
  });

  const me = (await (await t.send("/api/me", { cookie: sam.cookie })).json()) as {
    member: { role: string };
  };

  expect(me.member.role).toBe("member");
});
