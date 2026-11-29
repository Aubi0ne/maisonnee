// Contenu de l'instance `demo`, ajouté via les opérations du stockage et des modules (jamais de SQL).
// Point d'extension : chaque ticket ajoute ici son seeder. Ils s'exécutent dans l'ordre du tableau
// et lisent ce que les précédents ont rendu (`seeded`).
import { createSession } from "../../src/modules/auth/server";
import { createHousehold } from "../../src/modules/household/server";
import { createInvitation, joinHousehold } from "../../src/modules/invitation/server";
import type { Seeder } from "./index";

/**
 * Le foyer « La maison des Martin » (Europe/Paris) et son admin Alex 🦊, avec une session pour Alex
 * et une passkey (clé factice : la démo ne se connecte pas par WebAuthn, mais le profil la liste).
 */
const martinHousehold: Seeder = ({ storage, clock }) => {
  const created = createHousehold(
    storage,
    clock,
    {
      householdName: "La maison des Martin",
      memberName: "Alex",
      timeZone: "Europe/Paris",
    },
    {
      avatar: "🦊",
      passkey: {
        // Un identifiant base64url valide : le navigateur décode ceux qu'on exclut à l'ajout.
        id: Buffer.from("demo-passkey-alex").toString("base64url"),
        publicKey: crypto.getRandomValues(new Uint8Array(65)),
        counter: 0,
        transports: ["internal"],
        deviceName: "Mac · Safari",
      },
    },
  );
  if (!created.ok) throw new Error(`Seed du foyer impossible : ${created.reason}`);
  return {
    sessionToken: createSession(storage, clock, created.memberId),
    adminId: created.memberId,
  };
};

/** L'admin du foyer de démo, tel que le serveur le voit (rôle, foyer) pour agir en son nom. */
function adminOf({ storage }: Parameters<Seeder>[0], adminId: string | undefined) {
  const found = adminId ? storage.findMember(adminId) : undefined;
  if (!found) throw new Error("Seed impossible : le foyer d'Alex n'a pas été créé avant.");
  return found.member;
}

/** Sam 🐼 (membre, teinte 2) : il rejoint par une invitation, comme dans l'app. */
const sam: Seeder = (context) => {
  const { storage, clock, seeded } = context;
  const invitation = createInvitation(storage, clock, adminOf(context, seeded.adminId), {
    label: "Sam",
  });
  if (!invitation.ok)
    throw new Error(`Seed de l'invitation de Sam impossible : ${invitation.reason}`);
  const joined = joinHousehold(storage, clock, {
    token: invitation.token,
    name: "Sam",
    emoji: "🐼",
  });
  if (!joined.ok) throw new Error(`Seed de Sam impossible : ${joined.reason}`);
};

/** Une invitation en attente « Pour Camille » ; son jeton en clair sert aux captures. */
const camilleInvitation: Seeder = (context) => {
  const { storage, clock, seeded } = context;
  const invitation = createInvitation(storage, clock, adminOf(context, seeded.adminId), {
    label: "Camille",
  });
  if (!invitation.ok) {
    throw new Error(`Seed de l'invitation de Camille impossible : ${invitation.reason}`);
  }
  return { invitationToken: invitation.token };
};

export const demoContent: readonly Seeder[] = [martinHousehold, sam, camilleInvitation];
