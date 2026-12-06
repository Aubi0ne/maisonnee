import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../../web/lib/api";
import { meQuery } from "../../../auth/web";
import type {
  HouseholdMemberView,
  HouseholdSettingsInput,
  Role,
  UpdateProfileInput,
} from "../../index";

/** Les membres du foyer (visibles de tout membre connecté). */
export const membersQuery = queryOptions({
  queryKey: ["household", "members"],
  queryFn: async (): Promise<readonly HouseholdMemberView[]> => {
    const res = await api.household.$get();
    if (!res.ok) throw new Error(`GET /api/household : ${res.status}`);
    return (await res.json()).members;
  },
});

export type UpdateProfileOutcome =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: "invalid_member_name" | "name_taken" | "tint_taken" | "failed";
    };

async function patchProfile(input: UpdateProfileInput): Promise<UpdateProfileOutcome> {
  try {
    const res = await api.me.$patch({ json: input });
    if (res.ok) return { ok: true };
    if (res.status === 400 || res.status === 409) {
      const { error } = await res.json();
      if (error === "invalid_member_name" || error === "name_taken" || error === "tint_taken") {
        return { ok: false, reason: error };
      }
    }
    return { ok: false, reason: "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/**
 * Enregistre un changement de profil puis invalide `meQuery` (en-tête des onglets) et
 * `membersQuery` (liste de Foyer) : le nom, l'avatar et la teinte s'y voient aussitôt. Invalidé
 * aussi en cas d'échec : une teinte prise entre-temps disparaît alors du sélecteur.
 */
export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return async (input: UpdateProfileInput): Promise<UpdateProfileOutcome> => {
    const outcome = await patchProfile(input);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: meQuery.queryKey, exact: true }),
      queryClient.invalidateQueries({ queryKey: membersQuery.queryKey, exact: true }),
    ]);
    return outcome;
  };
}

export type MemberChangeOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "last_admin" | "not_found" | "failed" };

async function sendMemberChange(
  request: () => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>,
): Promise<MemberChangeOutcome> {
  try {
    const res = await request();
    if (res.ok) return { ok: true };
    if (res.status === 404) return { ok: false, reason: "not_found" };
    if (res.status === 409) {
      const { error } = (await res.json().catch(() => ({}))) as { error?: string };
      if (error === "last_admin") return { ok: false, reason: "last_admin" };
    }
    return { ok: false, reason: "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/**
 * Un admin promeut ou rétrograde un membre, ou le retire du foyer. Dans tous les cas la liste du
 * Foyer, `meQuery` (son propre rôle, les teintes libres) et les invitations (le retrait révoque
 * celles du membre) sont invalidées : l'écran reflète ce que le serveur a décidé.
 */
export function useMemberChanges() {
  const queryClient = useQueryClient();
  async function settle(outcome: MemberChangeOutcome): Promise<MemberChangeOutcome> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: meQuery.queryKey, exact: true }),
      queryClient.invalidateQueries({ queryKey: membersQuery.queryKey, exact: true }),
      queryClient.invalidateQueries({ queryKey: ["invitations"] }),
    ]);
    return outcome;
  }
  return {
    changeRole: async (id: string, role: Role) =>
      settle(
        await sendMemberChange(() => api.members[":id"].$patch({ param: { id }, json: { role } })),
      ),
    remove: async (id: string) =>
      settle(await sendMemberChange(() => api.members[":id"].$delete({ param: { id } }))),
  };
}

export type UpdateSettingsOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "invalid_quiet_hours" | "failed" };

/**
 * Enregistre les réglages du foyer (heures calmes, règle de validation) puis relit `meQuery` : le
 * résumé du Foyer et la prochaine ouverture de la sheet montrent l'état enregistré.
 */
export function useUpdateHouseholdSettings() {
  const queryClient = useQueryClient();
  return async (input: HouseholdSettingsInput): Promise<UpdateSettingsOutcome> => {
    let outcome: UpdateSettingsOutcome;
    try {
      const res = await api.household.settings.$patch({ json: input });
      if (res.ok) {
        outcome = { ok: true };
      } else if (res.status === 400) {
        const { error } = (await res.json().catch(() => ({}))) as { error?: string };
        outcome =
          error === "invalid_quiet_hours"
            ? { ok: false, reason: "invalid_quiet_hours" }
            : { ok: false, reason: "failed" };
      } else {
        outcome = { ok: false, reason: "failed" };
      }
    } catch {
      outcome = { ok: false, reason: "failed" };
    }
    await queryClient.invalidateQueries({ queryKey: meQuery.queryKey, exact: true });
    return outcome;
  };
}
