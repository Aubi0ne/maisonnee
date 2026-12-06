/**
 * Foyer et membres : règles pures partagées serveur + web (spec §4, GLOSSARY : Foyer, Membre,
 * Teinte). Aucune I/O ; l'accès au stockage vit dans `server.ts`.
 */
import { z } from "zod";

export type HouseholdId = string & { readonly __brand: "HouseholdId" };
export type MemberId = string & { readonly __brand: "MemberId" };

export type Role = "admin" | "member";
/** Teinte du membre dans son foyer (`--member-1` … `--member-8`). */
export type Tint = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export const MEMBER_NAME_MAX = 30;
/** Capacité d'un foyer : membres actifs + invitations en attente ≤ 8 (une teinte par membre). */
export const HOUSEHOLD_CAPACITY = 8;

/** Grille fixe des avatars emoji (animaux et visages) ; un EmojiPicker complet viendra plus tard. */
export const AVATAR_EMOJIS: readonly string[] = [
  "🦊",
  "🐼",
  "🐻",
  "🐨",
  "🐯",
  "🦁",
  "🐮",
  "🐷",
  "🐸",
  "🐵",
  "🐔",
  "🐧",
  "🦉",
  "🦄",
  "🐝",
  "🦋",
  "🐢",
  "🐙",
  "🐬",
  "🦒",
  "🐘",
  "🦔",
  "🐰",
  "🐶",
  "🐱",
  "😀",
  "😎",
  "🤓",
  "🥳",
  "😴",
];

export function isAvatarEmoji(value: string): boolean {
  return AVATAR_EMOJIS.includes(value);
}

/**
 * Le foyer ne peut plus inviter personne : chaque membre actif et chaque invitation en attente
 * occupe une place.
 */
export function householdIsFull(activeMembers: number, pendingInvitations: number): boolean {
  return activeMembers + pendingInvitations >= HOUSEHOLD_CAPACITY;
}
export const HOUSEHOLD_NAME_MAX = 60;
const TINTS: readonly Tint[] = [1, 2, 3, 4, 5, 6, 7, 8];

/** Thème choisi par le membre : suit l'appareil (`auto`), clair ou sombre. */
export const THEMES = ["auto", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export type NameCheck =
  | { readonly ok: true; readonly name: string }
  | { readonly ok: false; readonly reason: "empty" | "too_long" | "taken" };

/** Deux noms désignent le même membre : rognés, sans distinguer majuscules et minuscules. */
export const sameMemberName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase("fr") === b.trim().toLocaleLowerCase("fr");

function checkLength(raw: string, max: number): NameCheck {
  const name = raw.trim();
  if (name.length === 0) return { ok: false, reason: "empty" };
  if (Array.from(name).length > max) return { ok: false, reason: "too_long" };
  return { ok: true, name };
}

/**
 * Nom d'un membre : 1 à 30 caractères après `trim`, unique sans distinguer majuscules et minuscules parmi les
 * membres **actifs** (`activeNames` : les anciens membres n'y figurent pas).
 */
export function validateMemberName(raw: string, activeNames: readonly string[]): NameCheck {
  const checked = checkLength(raw, MEMBER_NAME_MAX);
  if (!checked.ok) return checked;
  if (activeNames.some((other) => sameMemberName(other, checked.name))) {
    return { ok: false, reason: "taken" };
  }
  return checked;
}

/** Nom du foyer : 1 à 60 caractères après `trim`. */
export function validateHouseholdName(raw: string): NameCheck {
  return checkLength(raw, HOUSEHOLD_NAME_MAX);
}

/**
 * Teintes que le membre peut choisir : la sienne et les teintes libres. `takenByOthers` : celles
 * des autres membres actifs, qui n'apparaissent pas dans le sélecteur.
 */
export function availableTints(takenByOthers: readonly Tint[], current: Tint): readonly Tint[] {
  return TINTS.filter((tint) => tint === current || !takenByOthers.includes(tint));
}

/** La première teinte libre parmi 1 à 8 ; `undefined` si les huit sont prises. */
export function firstFreeTint(used: readonly Tint[]): Tint | undefined {
  return TINTS.find((tint) => !used.includes(tint));
}

/** Identifiant de fuseau IANA reconnu par la plateforme. */
export function validateTimeZone(zone: string): boolean {
  if (zone.length === 0) return false;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone.length > 0;
  } catch {
    return false;
  }
}

// ── Réglages du foyer (spec §4.4, §4.5, ADR 0021) ─────────────────────────────

/** Heures calmes locales : aucune notification dans `[startHour, endHour)` (0–23, début ≠ fin). */
export type QuietHours = { readonly startHour: number; readonly endHour: number };

/** Plage par défaut : 21 h – 8 h, dans le fuseau du foyer. */
export const DEFAULT_QUIET_HOURS: QuietHours = { startHour: 21, endHour: 8 };

/** Qui peut valider une proposition : tout autre membre (défaut), ou seulement les admins. */
export const VALIDATION_RULES = ["any_other_member", "admins"] as const;
export type ValidationRule = (typeof VALIDATION_RULES)[number];
export const DEFAULT_VALIDATION_RULE: ValidationRule = "any_other_member";

export type HouseholdSettings = {
  readonly quietHours: QuietHours;
  readonly validationRule: ValidationRule;
};

export const DEFAULT_HOUSEHOLD_SETTINGS: HouseholdSettings = {
  quietHours: DEFAULT_QUIET_HOURS,
  validationRule: DEFAULT_VALIDATION_RULE,
};

export type HouseholdSettingsFailure = "invalid_quiet_hours" | "invalid_validation_rule";

export type HouseholdSettingsCheck =
  | { readonly ok: true; readonly settings: HouseholdSettings }
  | { readonly ok: false; readonly reason: HouseholdSettingsFailure };

const isHour = (value: number): boolean => Number.isInteger(value) && value >= 0 && value <= 23;

const isValidationRule = (value: string): value is ValidationRule =>
  (VALIDATION_RULES as readonly string[]).includes(value);

/** Valide les réglages saisis : deux heures pleines distinctes, une règle connue. */
export function validateHouseholdSettings(settings: {
  readonly quietHours: QuietHours;
  readonly validationRule: string;
}): HouseholdSettingsCheck {
  const { startHour, endHour } = settings.quietHours;
  if (!isHour(startHour) || !isHour(endHour) || startHour === endHour) {
    return { ok: false, reason: "invalid_quiet_hours" };
  }
  if (!isValidationRule(settings.validationRule)) {
    return { ok: false, reason: "invalid_validation_rule" };
  }
  return {
    ok: true,
    settings: {
      quietHours: { startHour, endHour },
      validationRule: settings.validationRule,
    },
  };
}

/** Corps de `PATCH /api/household/settings` : la plage et la règle, ensemble. */
export const HouseholdSettingsInput = z
  .object({
    quietHours: z
      .object({
        startHour: z.number().int().min(0).max(23),
        endHour: z.number().int().min(0).max(23),
      })
      .strict(),
    validationRule: z.enum(VALIDATION_RULES),
  })
  .strict();
export type HouseholdSettingsInput = z.infer<typeof HouseholdSettingsInput>;

/** L'instant est-il en heures calmes, et si oui quand la plage se termine-t-elle ? */
export type QuietHoursWindow =
  | { readonly active: false }
  | { readonly active: true; readonly endsAt: Temporal.Instant };

const isInQuietRange = (hour: number, { startHour, endHour }: QuietHours): boolean =>
  startHour < endHour ? hour >= startHour && hour < endHour : hour >= startHour || hour < endHour;

/**
 * La prochaine fin d'heures calmes après `instant`, à l'heure pleine locale. On propose les deux
 * occurrences d'une heure locale qui existe deux fois (passage à l'heure d'hiver) et la borne de la
 * transition quand l'heure de fin a été sautée (passage à l'heure d'été). Une borne qui laisserait
 * encore la plage active — 3 h–2 h à 03:00 le jour du saut — ne termine rien : on prend la
 * suivante.
 */
function quietHoursEnd(
  instant: Temporal.Instant,
  timeZone: string,
  quietHours: QuietHours,
): Temporal.Instant {
  const date = instant.toZonedDateTimeISO(timeZone).toPlainDate();
  const candidates = [0, 1, 2].flatMap((days) =>
    (["compatible", "later"] as const).map((disambiguation) =>
      date
        .add({ days })
        .toPlainDateTime(Temporal.PlainTime.from({ hour: quietHours.endHour }))
        .toZonedDateTime(timeZone, { disambiguation })
        .toInstant(),
    ),
  );
  const end = candidates
    .filter((candidate) => Temporal.Instant.compare(candidate, instant) > 0)
    .toSorted(Temporal.Instant.compare)
    .find((candidate) => !isInQuietRange(candidate.toZonedDateTimeISO(timeZone).hour, quietHours));
  if (!end) throw new Error(`Aucune fin d'heures calmes après ${instant.toString()}`);
  return end;
}

/**
 * « Cet instant est-il en heures calmes, et quand se terminent-elles ? » dans le fuseau du foyer.
 * Hors plage, `endsAt` est absent : il n'y a rien à différer.
 */
export function quietHoursAt(
  instant: Temporal.Instant,
  timeZone: string,
  quietHours: QuietHours,
): QuietHoursWindow {
  const hour = instant.toZonedDateTimeISO(timeZone).hour;
  if (!isInQuietRange(hour, quietHours)) return { active: false };
  return { active: true, endsAt: quietHoursEnd(instant, timeZone, quietHours) };
}

export type CreateHouseholdFailure =
  | "invalid_household_name"
  | "invalid_member_name"
  | "invalid_time_zone";

/**
 * Valide la création d'un foyer : le foyer n'existe pas encore, donc aucun nom de membre à éviter
 * et la première teinte (1) est libre pour son admin.
 */
export function validateNewHousehold(input: CreateHouseholdInput):
  | {
      readonly ok: true;
      readonly householdName: string;
      readonly memberName: string;
      readonly timeZone: string;
    }
  | { readonly ok: false; readonly reason: CreateHouseholdFailure } {
  const householdName = validateHouseholdName(input.householdName);
  if (!householdName.ok) return { ok: false, reason: "invalid_household_name" };
  const memberName = validateMemberName(input.memberName, []);
  if (!memberName.ok) return { ok: false, reason: "invalid_member_name" };
  if (!validateTimeZone(input.timeZone)) return { ok: false, reason: "invalid_time_zone" };
  return {
    ok: true,
    householdName: householdName.name,
    memberName: memberName.name,
    timeZone: input.timeZone,
  };
}

/** Corps de la création d'un foyer (l'admin est celui qui le crée). */
export const CreateHouseholdInput = z.object({
  householdName: z.string(),
  memberName: z.string(),
  timeZone: z.string(),
});
export type CreateHouseholdInput = z.infer<typeof CreateHouseholdInput>;

/** Avatar d'un membre : ses initiales, ou l'emoji de la grille qu'il a choisi. */
export type Avatar =
  | { readonly kind: "initials" }
  | { readonly kind: "emoji"; readonly emoji: string };

export const avatarOf = (emoji: string | undefined): Avatar =>
  emoji ? { kind: "emoji", emoji } : { kind: "initials" };

const AvatarInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("initials") }).strict(),
  z.object({ kind: z.literal("emoji"), emoji: z.string().refine(isAvatarEmoji) }).strict(),
]);

/**
 * Corps de `PATCH /api/me` : chaque champ est facultatif et seuls ceux présents changent. Le nom
 * est vérifié ensuite par `validateMemberName` (il dépend des autres membres).
 */
export const UpdateProfileInput = z
  .object({
    name: z.string(),
    avatar: AvatarInput,
    tint: z.number().pipe(z.union(TINTS.map((tint) => z.literal(tint)))),
    theme: z.enum(THEMES),
  })
  .partial()
  .strict();
export type UpdateProfileInput = z.infer<typeof UpdateProfileInput>;

/** Un membre tel que le voient les écrans. */
export type MemberView = {
  readonly id: string;
  readonly name: string;
  readonly role: Role;
  readonly tint: Tint;
  readonly avatar: Avatar;
  /** Thème enregistré sur le membre : il l'emporte sur la copie locale de l'appareil. */
  readonly theme: Theme;
};

/** Un membre dans la liste du Foyer : il porte en plus son jour d'arrivée. */
export type HouseholdMemberView = MemberView & {
  /** Jour d'arrivée dans le foyer (`AAAA-MM-JJ`, fuseau du foyer). */
  readonly joinedOn: string;
};

export type HouseholdView = {
  readonly name: string;
  readonly timeZone: string;
  readonly quietHours: QuietHours;
  readonly validationRule: ValidationRule;
};

export type Me = {
  readonly member: MemberView;
  readonly household: HouseholdView;
  /** Teintes du sélecteur du profil : la sienne et les libres (`availableTints`). */
  readonly availableTints: readonly Tint[];
};

/** Ce qu'un admin peut faire à un membre (fiche du membre, GLOSSARY : Admin, Lien de récupération). */
export type MemberAction = "promote" | "demote" | "remove" | "recover";

/** Qui agit ou subit : son identifiant et son rôle suffisent aux règles. */
export type MemberActor = { readonly id: string; readonly role: Role };

export type MemberActionCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "forbidden" | "last_admin" };

const MEMBER_ACTIONS: readonly MemberAction[] = ["promote", "demote", "remove", "recover"];

const FORBIDDEN = { ok: false, reason: "forbidden" } as const;
const ALLOWED = { ok: true } as const;

/** La rétrogradation : seul le dernier admin ne peut pas se rétrograder lui-même. */
function checkDemote(
  actor: MemberActor,
  target: MemberActor,
  adminCount: number,
): MemberActionCheck {
  if (target.role !== "admin") return FORBIDDEN;
  return actor.id === target.id && adminCount <= 1 ? { ok: false, reason: "last_admin" } : ALLOWED;
}

/**
 * `actor` peut-il faire `action` à `target` ? `adminCount` : les admins **actifs** du foyer.
 * Seul un admin agit ; personne ne se retire ni ne se génère de lien de récupération ; le dernier
 * admin ne se rétrograde pas (`last_admin`, pour expliquer pourquoi l'action est absente). Comme
 * l'acteur est toujours un admin qui reste en place, aucune action permise ne laisse le foyer sans admin.
 */
export function checkMemberAction(
  actor: MemberActor,
  target: MemberActor,
  action: MemberAction,
  adminCount: number,
): MemberActionCheck {
  if (actor.role !== "admin") return FORBIDDEN;
  if (action === "promote") return target.role === "member" ? ALLOWED : FORBIDDEN;
  if (action === "demote") return checkDemote(actor, target, adminCount);
  return actor.id === target.id ? FORBIDDEN : ALLOWED;
}

/** Les actions que `actor` peut faire à `target`, dans l'ordre d'affichage de la fiche. */
export function permittedActions(
  actor: MemberActor,
  target: MemberActor,
  adminCount: number,
): readonly MemberAction[] {
  return MEMBER_ACTIONS.filter((action) => checkMemberAction(actor, target, action, adminCount).ok);
}

/** Corps de `PATCH /api/members/:id` : le nouveau rôle (promouvoir ou rétrograder). */
export const ChangeRoleInput = z.object({ role: z.enum(["admin", "member"]) }).strict();
export type ChangeRoleInput = z.infer<typeof ChangeRoleInput>;
