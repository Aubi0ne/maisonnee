import { expect, test } from "bun:test";
import { array, assert, boolean, constantFrom, integer, nat, property, record } from "fast-check";
import {
  checkMemberAction,
  permittedActions,
  type MemberAction,
  type MemberActor,
  type Role,
} from "../index";

const alex: MemberActor = { id: "alex", role: "admin" };
const sam: MemberActor = { id: "sam", role: "member" };
const robin: MemberActor = { id: "robin", role: "admin" };

test("un membre non admin n'a aucune action, ni sur lui ni sur les autres", () => {
  expect(permittedActions(sam, sam, 1)).toEqual([]);
  expect(permittedActions(sam, alex, 1)).toEqual([]);
  expect(permittedActions(sam, { id: "lou", role: "member" }, 1)).toEqual([]);
});

test("un admin peut promouvoir, retirer et générer un lien de récupération pour un membre", () => {
  expect(permittedActions(alex, sam, 1)).toEqual(["promote", "remove", "recover"]);
});

test("un admin peut rétrograder, retirer et récupérer un autre admin", () => {
  expect(permittedActions(alex, robin, 2)).toEqual(["demote", "remove", "recover"]);
});

test("un admin ne peut ni se retirer ni se générer un lien de récupération", () => {
  expect(permittedActions(alex, alex, 2)).toEqual(["demote"]);
  expect(checkMemberAction(alex, alex, "remove", 2)).toEqual({ ok: false, reason: "forbidden" });
  expect(checkMemberAction(alex, alex, "recover", 2)).toEqual({ ok: false, reason: "forbidden" });
});

test("le dernier admin ne peut pas se rétrograder : le foyer garde au moins un admin", () => {
  expect(permittedActions(alex, alex, 1)).toEqual([]);
  expect(checkMemberAction(alex, alex, "demote", 1)).toEqual({ ok: false, reason: "last_admin" });
});

test("promouvoir un admin ou rétrograder un membre est sans objet donc refusé", () => {
  expect(checkMemberAction(alex, robin, "promote", 2)).toEqual({ ok: false, reason: "forbidden" });
  expect(checkMemberAction(alex, sam, "demote", 1)).toEqual({ ok: false, reason: "forbidden" });
});

// --- Propriété : quelle que soit la séquence d'actions permises, il reste un admin ---------------

type Person = { id: string; role: Role };

const action = constantFrom<MemberAction>("promote", "demote", "remove", "recover");
const step = record({ actor: nat(), target: nat(), action });
const household = array(constantFrom<Role>("admin", "member"), {
  minLength: 1,
  maxLength: 8,
});

/** L'effet d'une action sur les membres actifs (le modèle, côté test, de ce que fait le serveur). */
function apply(people: Person[], act: MemberAction, targetId: string): Person[] {
  if (act === "remove") return people.filter((person) => person.id !== targetId);
  if (act === "recover") return people;
  const role: Role = act === "promote" ? "admin" : "member";
  return people.map((person) => (person.id === targetId ? { ...person, role } : person));
}

const adminCount = (people: readonly Person[]) =>
  people.filter((person) => person.role === "admin").length;

test("quelle que soit la séquence d'actions permises, le foyer garde au moins un admin", () => {
  assert(
    property(household, array(step, { maxLength: 60 }), (roles, steps) => {
      let people: Person[] = roles.map((role, index) => ({ id: `m${index}`, role }));
      // Au moins un admin au départ : l'invariant est conservé, pas créé.
      if (adminCount(people) === 0)
        people = people.map((p, i) => (i === 0 ? { ...p, role: "admin" } : p));

      for (const { actor, target, action: wanted } of steps) {
        const actorPerson = people[actor % people.length];
        const targetPerson = people[target % people.length];
        if (!actorPerson || !targetPerson) continue;
        const allowed = permittedActions(actorPerson, targetPerson, adminCount(people));
        if (!allowed.includes(wanted)) continue;
        people = apply(people, wanted, targetPerson.id);
        expect(adminCount(people)).toBeGreaterThanOrEqual(1);
      }
    }),
    { numRuns: 500 },
  );
});

test("permittedActions et checkMemberAction s'accordent pour toute situation", () => {
  assert(
    property(
      constantFrom<Role>("admin", "member"),
      constantFrom<Role>("admin", "member"),
      boolean(),
      integer({ min: 1, max: 8 }),
      (actorRole, targetRole, self, admins) => {
        const actorPerson = { id: "a", role: actorRole };
        const targetPerson = self ? actorPerson : { id: "b", role: targetRole };
        const allowed = permittedActions(actorPerson, targetPerson, admins);
        for (const candidate of ["promote", "demote", "remove", "recover"] as const) {
          expect(checkMemberAction(actorPerson, targetPerson, candidate, admins).ok).toBe(
            allowed.includes(candidate),
          );
        }
      },
    ),
  );
});
