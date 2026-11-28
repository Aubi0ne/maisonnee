import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { api } from "../../../../web/lib/api";
import { applyTheme } from "../../../../web/lib/theme";
import type { Me } from "../../../household";

/** Le membre connecté (`null` sans session valide). */
export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async (): Promise<Me | null> => {
    const res = await api.me.$get();
    if (res.status === 401) return null;
    if (!res.ok) throw new Error("GET /api/me a échoué");
    return res.json();
  },
});

/** Les passkeys du membre connecté, avec leur âge déjà calculé par le serveur. */
export const passkeysQuery = queryOptions({
  queryKey: ["me", "passkeys"],
  queryFn: async () => {
    const res = await api.me.passkeys.$get();
    if (!res.ok) throw new Error(`GET /api/me/passkeys : ${res.status}`);
    return res.json();
  },
});

/** `true` dès qu'un foyer existe sur l'instance : plus de création possible (ADR 0011). */
export const instanceQuery = queryOptions({
  queryKey: ["instance"],
  queryFn: async (): Promise<{ hasHousehold: boolean }> => {
    const res = await api.instance.$get();
    if (!res.ok) throw new Error(`GET /api/instance : ${res.status}`);
    return res.json();
  },
});

/** Garde des écrans de l'app : sans session, retour à `/bienvenue`. */
export async function requireSignedIn(queryClient: QueryClient): Promise<Me> {
  const me = await queryClient.ensureQueryData(meQuery);
  if (!me) throw redirect({ to: "/bienvenue" });
  return me;
}

/** Garde des écrans d'entrée : connecté, on est renvoyé à `/`. */
export async function redirectIfSignedIn(queryClient: QueryClient): Promise<void> {
  const me = await queryClient.ensureQueryData(meQuery);
  if (me) throw redirect({ to: "/" });
}

/** Garde de `/creer-foyer` : un foyer existe déjà, on retourne à `/bienvenue`. */
export async function requireEmptyInstance(queryClient: QueryClient): Promise<void> {
  const { hasHousehold } = await queryClient.fetchQuery({ ...instanceQuery, staleTime: 0 });
  if (hasHousehold) throw redirect({ to: "/bienvenue" });
}

/**
 * Mémorise la session ouverte (ou fermée) pour que les gardes la voient sans nouvel appel. À
 * l'ouverture d'une session, le thème du serveur l'emporte sur la copie locale de l'appareil.
 */
export function setSignedIn(queryClient: QueryClient, me: Me | null): void {
  if (me) applyTheme(me.member.theme);
  queryClient.setQueryData(meQuery.queryKey, me);
  if (me) queryClient.setQueryData(instanceQuery.queryKey, { hasHousehold: true });
}
