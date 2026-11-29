import { expect, test } from "bun:test";
import {
  addMember,
  createTestApp,
  inviteToken,
  joinAsMember,
  sessionCookieOf,
  signIn,
  signUpAdmin,
  type TestApp,
} from "../../testing";

type HouseholdMembers = {
  members: { id: string; name: string; role: string; tint: number; joinedOn: string }[];
};

const idOf = async (t: TestApp, cookie: string) =>
  ((await (await t.send("/api/me", { cookie })).json()) as { member: { id: string } }).member.id;

const listMembers = async (t: TestApp, cookie: string) =>
  ((await (await t.send("/api/household", { cookie })).json()) as HouseholdMembers).members;

const setRole = (t: TestApp, cookie: string | undefined, id: string, role: "admin" | "member") =>
  t.send(`/api/members/${id}`, { method: "PATCH", cookie, json: { role } });

const remove = (t: TestApp, cookie: string | undefined, id: string) =>
  t.send(`/api/members/${id}`, { method: "DELETE", cookie });

/** Le foyer d'Alex (admin) avec Sam (membre, teinte 2). */
async function householdWithSam() {
  const t = createTestApp();
  const alex = await signUpAdmin(t);
  const alexId = await idOf(t, alex.cookie);
  const sam = addMember(t, alexId, { name: "Sam", tint: 2 });
  return { t, alex: { ...alex, id: alexId }, sam };
}

test("la liste du foyer donne le jour d'arrivée de chaque membre dans le fuseau du foyer", async () => {
  const { t, alex } = await householdWithSam();

  const members = await listMembers(t, alex.cookie);

  expect(members.map((member) => member.joinedOn)).toEqual(["2026-11-24", "2026-11-24"]);
});

test("un admin promeut un membre admin, puis le rétrograde", async () => {
  const { t, alex, sam } = await householdWithSam();

  const promoted = await setRole(t, alex.cookie, sam.memberId, "admin");
  expect(promoted.status).toBe(204);
  expect((await listMembers(t, alex.cookie))[1]?.role).toBe("admin");

  const demoted = await setRole(t, alex.cookie, sam.memberId, "member");
  expect(demoted.status).toBe(204);
  expect((await listMembers(t, alex.cookie))[1]?.role).toBe("member");
});

test("un membre non admin ne change aucun rôle et ne retire personne : 403", async () => {
  const { t, alex, sam } = await householdWithSam();

  const promote = await setRole(t, sam.cookie, sam.memberId, "admin");
  const demote = await setRole(t, sam.cookie, alex.id, "member");
  const removal = await remove(t, sam.cookie, alex.id);

  for (const res of [promote, demote, removal]) {
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
  }
  expect((await listMembers(t, alex.cookie)).map((member) => member.role)).toEqual([
    "admin",
    "member",
  ]);
});

test("changer un rôle ou retirer sans session est refusé en 401, un membre inconnu en 404", async () => {
  const { t, alex } = await householdWithSam();

  expect((await setRole(t, undefined, alex.id, "member")).status).toBe(401);
  expect((await remove(t, undefined, alex.id)).status).toBe(401);
  const unknown = await remove(t, alex.cookie, crypto.randomUUID());
  expect(unknown.status).toBe(404);
  expect(await unknown.json()).toEqual({ error: "not_found" });
  expect((await setRole(t, alex.cookie, crypto.randomUUID(), "admin")).status).toBe(404);
});

test("un rôle déjà tenu ou un corps invalide est refusé", async () => {
  const { t, alex, sam } = await householdWithSam();

  expect((await setRole(t, alex.cookie, sam.memberId, "member")).status).toBe(403);
  const invalid = await t.send(`/api/members/${sam.memberId}`, {
    method: "PATCH",
    cookie: alex.cookie,
    json: { role: "owner" },
  });
  expect(invalid.status).toBe(400);
});

test("le dernier admin ne peut pas se rétrograder : 409 last_admin", async () => {
  const { t, alex } = await householdWithSam();

  const res = await setRole(t, alex.cookie, alex.id, "member");

  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "last_admin" });
  expect((await listMembers(t, alex.cookie))[0]?.role).toBe("admin");
});

test("avec un second admin, un admin peut se rétrograder", async () => {
  const { t, alex, sam } = await householdWithSam();
  await setRole(t, alex.cookie, sam.memberId, "admin");

  const res = await setRole(t, alex.cookie, alex.id, "member");

  expect(res.status).toBe(204);
  expect((await listMembers(t, sam.cookie)).map((member) => member.role)).toEqual([
    "member",
    "admin",
  ]);
});

test("deux rétrogradations concurrentes ne laissent pas le foyer sans admin", async () => {
  const { t, alex, sam } = await householdWithSam();
  await setRole(t, alex.cookie, sam.memberId, "admin");

  const [first, second] = await Promise.all([
    setRole(t, alex.cookie, alex.id, "member"),
    setRole(t, sam.cookie, sam.memberId, "member"),
  ]);

  expect([first.status, second.status].toSorted()).toEqual([204, 409]);
  const admins = (await listMembers(t, alex.cookie)).filter((member) => member.role === "admin");
  expect(admins).toHaveLength(1);
});

test("personne ne peut se retirer soi-même : 403", async () => {
  const { t, alex } = await householdWithSam();

  const res = await remove(t, alex.cookie, alex.id);

  expect(res.status).toBe(403);
  expect(await listMembers(t, alex.cookie)).toHaveLength(2);
});

test("un admin peut retirer un autre admin", async () => {
  const { t, alex, sam } = await householdWithSam();
  await setRole(t, alex.cookie, sam.memberId, "admin");

  const res = await remove(t, sam.cookie, alex.id);

  expect(res.status).toBe(204);
  expect((await listMembers(t, sam.cookie)).map((member) => member.name)).toEqual(["Sam"]);
});

test("retirer un membre : il disparaît du foyer et sa requête suivante reçoit 401", async () => {
  const { t, alex, sam } = await householdWithSam();
  expect((await t.send("/api/me", { cookie: sam.cookie })).status).toBe(200);

  const res = await remove(t, alex.cookie, sam.memberId);

  expect(res.status).toBe(204);
  expect((await listMembers(t, alex.cookie)).map((member) => member.name)).toEqual(["Alex"]);
  for (const path of ["/api/me", "/api/household", "/api/invitations"]) {
    expect((await t.send(path, { cookie: sam.cookie })).status).toBe(401);
  }
});

test("retirer un membre révoque ses passkeys : elles ne permettent plus de se connecter", async () => {
  const t = createTestApp();
  const alex = await signUpAdmin(t);
  const sam = await joinAsMember(t, {
    token: (await inviteToken(t, alex.cookie)).token,
    name: "Sam",
  });
  const samId = await idOf(t, sam.cookie);
  expect((await signIn(t, sam.authenticator)).status).toBe(200);

  await remove(t, alex.cookie, samId);

  const res = await signIn(t, sam.authenticator);
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ error: "unknown_passkey" });
});

test("retirer un membre supprime toutes ses sessions", async () => {
  const t = createTestApp();
  const alex = await signUpAdmin(t);
  const sam = await joinAsMember(t, {
    token: (await inviteToken(t, alex.cookie)).token,
    name: "Sam",
  });
  const second = await signIn(t, sam.authenticator);
  const secondCookie = sessionCookieOf(second);
  const samId = await idOf(t, sam.cookie);

  await remove(t, alex.cookie, samId);

  expect((await t.send("/api/me", { cookie: sam.cookie })).status).toBe(401);
  expect((await t.send("/api/me", { cookie: secondCookie })).status).toBe(401);
});

test("retirer un membre révoque les invitations qu'il a émises", async () => {
  const { t, alex, sam } = await householdWithSam();
  await setRole(t, alex.cookie, sam.memberId, "admin");
  const issued = await inviteToken(t, sam.cookie, "Léa");
  const byAlex = await inviteToken(t, alex.cookie, "Jo");

  await remove(t, alex.cookie, sam.memberId);

  const revoked = await t.send("/api/join/preview", {
    method: "POST",
    json: { token: issued.token },
  });
  expect(revoked.status).toBe(410);
  expect(await revoked.json()).toEqual({ error: "invitation_revoked" });
  const kept = await t.send("/api/join/preview", { method: "POST", json: { token: byAlex.token } });
  expect(kept.status).toBe(200);
  const pending = (await (await t.send("/api/invitations", { cookie: alex.cookie })).json()) as {
    invitations: { label: string }[];
  };
  expect(pending.invitations.map((invitation) => invitation.label)).toEqual(["Jo"]);
});

test("retirer un membre libère sa teinte et son prénom", async () => {
  const { t, alex, sam } = await householdWithSam();
  const before = (await (await t.send("/api/me", { cookie: alex.cookie })).json()) as {
    availableTints: number[];
  };
  expect(before.availableTints).toEqual([1, 3, 4, 5, 6, 7, 8]);

  await remove(t, alex.cookie, sam.memberId);

  const after = (await (await t.send("/api/me", { cookie: alex.cookie })).json()) as {
    availableTints: number[];
  };
  expect(after.availableTints).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  const newSam = await joinAsMember(t, {
    token: (await inviteToken(t, alex.cookie)).token,
    name: "sam",
  });
  const me = (await (await t.send("/api/me", { cookie: newSam.cookie })).json()) as {
    member: { id: string; name: string; tint: number };
  };
  expect(me.member).toEqual(expect.objectContaining({ name: "sam", tint: 2 }));
  expect(me.member.id).not.toBe(sam.memberId);
});

test("un ancien membre ne peut plus être retiré, promu ni récupéré : 404", async () => {
  const { t, alex, sam } = await householdWithSam();
  await remove(t, alex.cookie, sam.memberId);

  expect((await remove(t, alex.cookie, sam.memberId)).status).toBe(404);
  expect((await setRole(t, alex.cookie, sam.memberId, "admin")).status).toBe(404);
  const link = await t.send(`/api/members/${sam.memberId}/recovery-link`, {
    method: "POST",
    cookie: alex.cookie,
  });
  expect(link.status).toBe(404);
});

test("retirer un membre libère sa place : le foyer plein peut inviter de nouveau", async () => {
  const { t, alex } = await householdWithSam();
  const last = addMember(t, alex.id, { name: "Dernier", tint: 3 });
  for (const [index, name] of ["Jo", "Léa", "Noé", "Inès", "Malo"].entries()) {
    addMember(t, alex.id, { name, tint: (index + 4) as 4 });
  }
  const full = await t.send("/api/invitations", { method: "POST", cookie: alex.cookie, json: {} });
  expect(full.status).toBe(409);

  await remove(t, alex.cookie, last.memberId);

  const again = await t.send("/api/invitations", { method: "POST", cookie: alex.cookie, json: {} });
  expect(again.status).toBe(201);
});
