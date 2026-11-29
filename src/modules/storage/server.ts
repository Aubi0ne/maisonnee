/**
 * Stockage de Maisonnée (ADR 0003, 0013) : des opérations métier, jamais de SQL hors de ce module.
 * Chaque contexte y ajoute une section (`lib/server/sections/<contexte>.ts`) ; `Storage` est
 * leur intersection. Seul ce module importe `bun:sqlite` et `drizzle-orm` (règle de seam).
 */
import { openDatabase } from "./lib/server/database";
import { authSection, type AuthSection } from "./lib/server/sections/auth";
import { healthSection, type HealthSection } from "./lib/server/sections/health";
import { householdSection, type HouseholdSection } from "./lib/server/sections/household";
import { invitationSection, type InvitationSection } from "./lib/server/sections/invitation";

export type {
  AddedPasskey,
  AuthSection,
  ChallengeKind,
  DeletedPasskey,
  NewMemberPasskey,
  PasskeySummary,
  StoredPasskey,
  StoredSession,
} from "./lib/server/sections/auth";
export type { HealthSection } from "./lib/server/sections/health";
export type {
  CreatedHousehold,
  HouseholdSection,
  MemberPatch,
  NewHousehold,
  NewMember,
  NewPasskey,
  StoredHousehold,
  StoredMember,
  UpdatedMember,
} from "./lib/server/sections/household";
export type {
  FoundInvitation,
  InvitationSection,
  JoinedHousehold,
  NewInvitation,
  NewJoiningMember,
  StoredInvitation,
} from "./lib/server/sections/invitation";

export type Storage = HealthSection & HouseholdSection & AuthSection & InvitationSection;

export type OpenedStorage = Storage & {
  /** Ferme la base : toute opération ultérieure échoue. */
  readonly close: () => void;
};

/** Ouvre la base SQLite, applique pragmas et migrations versionnées, et renvoie le stockage. */
export function openStorage(path: string): OpenedStorage {
  const { db, sqlite } = openDatabase(path);
  return {
    ...healthSection(db),
    ...householdSection(db),
    ...authSection(db),
    ...invitationSection(db),
    close: () => sqlite.close(),
  };
}
