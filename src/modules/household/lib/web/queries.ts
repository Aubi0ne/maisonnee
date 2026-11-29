import { queryOptions } from "@tanstack/react-query";
import { api } from "../../../../web/lib/api";
import type { MemberView } from "../../index";

/** Les membres du foyer (visibles de tout membre connecté). */
export const membersQuery = queryOptions({
  queryKey: ["household", "members"],
  queryFn: async (): Promise<readonly MemberView[]> => {
    const res = await api.household.$get();
    if (!res.ok) throw new Error(`GET /api/household : ${res.status}`);
    return (await res.json()).members;
  },
});
