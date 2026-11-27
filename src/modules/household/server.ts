/**
 * Foyer côté serveur : le service de création du foyer et la lecture du membre connecté. Le service
 * ne connaît pas WebAuthn (la passkey est une donnée optionnelle), pour que le seed puisse créer un
 * foyer sans cérémonie. Une instance n'accueille qu'un foyer (ADR 0011).
 */
import type { Clock } from "../clock";
import type { NewPasskey, Storage } from "../storage/server";
import {
  firstFreeTint,
  validateNewHousehold,
  type CreateHouseholdFailure as InvalidInput,
  type CreateHouseholdInput,
  type Me,
} from "./index";

export type CreateHouseholdFailure = InvalidInput | "household_exists";

export type CreateHouseholdResult =
  | { readonly ok: true; readonly householdId: string; readonly memberId: string }
  | { readonly ok: false; readonly reason: CreateHouseholdFailure };

export type CreateHouseholdOptions = {
  /** Identifiant du futur admin, quand il est déjà connu (il sert de `user.id` WebAuthn). */
  readonly memberId?: string | undefined;
  readonly passkey?: NewPasskey | undefined;
};

type HouseholdStorage = Pick<Storage, "createHousehold">;

/**
 * Valide puis crée le foyer et son admin (teinte 1). `household_exists` si l'instance a déjà un
 * foyer, même quand deux créations arrivent en même temps (transaction côté stockage).
 */
export function createHousehold(
  storage: HouseholdStorage,
  clock: Clock,
  input: CreateHouseholdInput,
  options: CreateHouseholdOptions = {},
): CreateHouseholdResult {
  const valid = validateNewHousehold(input);
  if (!valid.ok) return valid;
  const tint = firstFreeTint([]);
  if (tint === undefined) throw new Error("Aucune teinte libre pour le premier membre");

  return storage.createHousehold({
    householdId: crypto.randomUUID(),
    name: valid.householdName,
    timeZone: valid.timeZone,
    admin: { id: options.memberId ?? crypto.randomUUID(), name: valid.memberName, tint },
    passkey: options.passkey,
    now: clock(),
  });
}

/** Le membre et son foyer tels que les voient les écrans. */
export function getMe(storage: Pick<Storage, "findMember">, memberId: string): Me | undefined {
  const found = storage.findMember(memberId);
  if (!found) return undefined;
  const { member, household } = found;
  return {
    member: {
      id: member.id,
      name: member.name,
      role: member.role,
      tint: member.tint,
      avatar: { kind: "initials" },
    },
    household: { name: household.name, timeZone: household.timeZone },
  };
}
