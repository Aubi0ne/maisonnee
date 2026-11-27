// Contenu de l'instance `demo`, ajouté via les opérations du stockage et des modules (jamais de SQL).
// Point d'extension : chaque ticket ajoute ici son seeder (Sam : T4 ; invitation « Pour Camille » :
// T5). Ils s'exécutent dans l'ordre du tableau.
import { createSession } from "../../src/modules/auth/server";
import { createHousehold } from "../../src/modules/household/server";
import type { Seeder } from "./index";

/** Le foyer « La maison des Martin » (Europe/Paris) et son admin Alex, avec une session pour Alex. */
const martinHousehold: Seeder = ({ storage, clock }) => {
  const created = createHousehold(storage, clock, {
    householdName: "La maison des Martin",
    memberName: "Alex",
    timeZone: "Europe/Paris",
  });
  if (!created.ok) throw new Error(`Seed du foyer impossible : ${created.reason}`);
  return { sessionToken: createSession(storage, clock, created.memberId) };
};

export const demoContent: readonly Seeder[] = [martinHousehold];
