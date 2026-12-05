/**
 * Foyer côté serveur : le service de création du foyer et la lecture du membre connecté. Le service
 * ne connaît pas WebAuthn (la passkey est une donnée optionnelle), pour que le seed puisse créer un
 * foyer sans cérémonie. Une instance n'accueille qu'un foyer (ADR 0011).
 */
import type { Clock } from "../clock";
import type { MemberPatch, NewPasskey, Storage, StoredMember } from "../storage/server";
import {
  availableTints,
  avatarOf,
  firstFreeTint,
  isAvatarEmoji,
  validateHouseholdSettings,
  validateMemberName,
  validateNewHousehold,
  type CreateHouseholdFailure as InvalidInput,
  type CreateHouseholdInput,
  type HouseholdMemberView,
  type HouseholdSettings,
  type HouseholdSettingsFailure,
  type HouseholdSettingsInput,
  type Me,
  type MemberView,
  type UpdateProfileInput,
} from "./index";

export type CreateHouseholdFailure = InvalidInput | "household_exists";

export type CreateHouseholdResult =
  | { readonly ok: true; readonly householdId: string; readonly memberId: string }
  | { readonly ok: false; readonly reason: CreateHouseholdFailure };

export type CreateHouseholdOptions = {
  /** Identifiant du futur admin, quand il est déjà connu (il sert de `user.id` WebAuthn). */
  readonly memberId?: string | undefined;
  readonly passkey?: NewPasskey | undefined;
  /** Emoji de la grille d'avatars (le seed donne 🦊 à Alex) ; absent : initiales. */
  readonly avatar?: string | undefined;
};

type HouseholdStorage = Pick<Storage, "createHousehold">;

export type UpdateProfileFailure = "invalid_member_name" | "name_taken" | "tint_taken";

export type UpdateProfileResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: UpdateProfileFailure };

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
  if (options.avatar !== undefined && !isAvatarEmoji(options.avatar)) {
    throw new Error(`Avatar hors de la grille : ${options.avatar}`);
  }
  const tint = firstFreeTint([]);
  if (tint === undefined) throw new Error("Aucune teinte libre pour le premier membre");

  return storage.createHousehold({
    householdId: crypto.randomUUID(),
    name: valid.householdName,
    timeZone: valid.timeZone,
    admin: {
      id: options.memberId ?? crypto.randomUUID(),
      name: valid.memberName,
      tint,
      avatar: options.avatar,
    },
    passkey: options.passkey,
    now: clock(),
  });
}

export const toMemberView = (member: StoredMember): MemberView => ({
  id: member.id,
  name: member.name,
  role: member.role,
  tint: member.tint,
  avatar: avatarOf(member.avatar),
  theme: member.theme,
});

/** Un membre de la liste du Foyer : son jour d'arrivée est celui du fuseau du foyer. */
export const toHouseholdMemberView = (
  member: StoredMember,
  timeZone: string,
): HouseholdMemberView => ({
  ...toMemberView(member),
  joinedOn: member.createdAt.toZonedDateTimeISO(timeZone).toPlainDate().toString(),
});

/** Le membre et son foyer tels que les voient les écrans. */
export function getMe(
  storage: Pick<Storage, "findMember" | "listOtherMembers">,
  memberId: string,
): Me | undefined {
  const found = storage.findMember(memberId);
  if (!found) return undefined;
  const { member, household } = found;
  const others = storage.listOtherMembers(memberId);
  return {
    member: toMemberView(member),
    household: {
      name: household.name,
      timeZone: household.timeZone,
      quietHours: household.quietHours,
      validationRule: household.validationRule,
    },
    availableTints: availableTints(
      others.map((other) => other.tint),
      member.tint,
    ),
  };
}

export type UpdateHouseholdSettingsFailure = HouseholdSettingsFailure | "forbidden" | "not_found";

export type UpdateHouseholdSettingsResult =
  | { readonly ok: true; readonly settings: HouseholdSettings }
  | { readonly ok: false; readonly reason: UpdateHouseholdSettingsFailure };

/**
 * Change les réglages du foyer (heures calmes, règle de validation) : un admin seulement, et les
 * réglages sont validés avant toute écriture. Le foyer n'a qu'un seul admin par action ; l'appelant
 * relit `getMe` pour rendre l'état enregistré.
 */
export function updateHouseholdSettings(
  storage: Pick<Storage, "findMember" | "updateHouseholdSettings">,
  memberId: string,
  input: HouseholdSettingsInput,
): UpdateHouseholdSettingsResult {
  const found = storage.findMember(memberId);
  if (!found) return { ok: false, reason: "not_found" };
  if (found.member.role !== "admin") return { ok: false, reason: "forbidden" };
  const checked = validateHouseholdSettings(input);
  if (!checked.ok) return checked;
  storage.updateHouseholdSettings(found.household.id, checked.settings);
  return checked;
}

/** Le patch du stockage : seuls les champs présents, l'avatar en emoji ou `null` (initiales). */
function toPatch(input: UpdateProfileInput, name: string | undefined): MemberPatch {
  return {
    ...(name === undefined ? {} : { name }),
    ...(input.avatar === undefined
      ? {}
      : { avatar: input.avatar.kind === "emoji" ? input.avatar.emoji : null }),
    ...(input.tint === undefined ? {} : { tint: input.tint }),
    ...(input.theme === undefined ? {} : { theme: input.theme }),
  };
}

/**
 * Change le profil du membre (nom, avatar, teinte, thème). Le nom suit les règles du domaine et
 * reste unique parmi les autres membres ; une teinte prise entre-temps échoue en `tint_taken`
 * (l'index unique du stockage tranche). Rien n'est écrit si le nom est refusé.
 */
export function updateProfile(
  storage: Pick<Storage, "listOtherMembers" | "updateMember">,
  memberId: string,
  input: UpdateProfileInput,
): UpdateProfileResult {
  let name: string | undefined;
  if (input.name !== undefined) {
    const others = storage.listOtherMembers(memberId).map((other) => other.name);
    const checked = validateMemberName(input.name, others);
    if (!checked.ok) {
      return {
        ok: false,
        reason: checked.reason === "taken" ? "name_taken" : "invalid_member_name",
      };
    }
    name = checked.name;
  }
  const updated = storage.updateMember(memberId, toPatch(input, name));
  if (updated.ok) return { ok: true };
  if (updated.reason === "tint_taken") return { ok: false, reason: "tint_taken" };
  throw new Error(`Membre introuvable : ${memberId}`);
}
