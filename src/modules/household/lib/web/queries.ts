import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../../web/lib/api";
import { meQuery } from "../../../auth/web";
import type { MemberView, UpdateProfileInput } from "../../index";

/** Les membres du foyer (visibles de tout membre connecté). */
export const membersQuery = queryOptions({
  queryKey: ["household", "members"],
  queryFn: async (): Promise<readonly MemberView[]> => {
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
