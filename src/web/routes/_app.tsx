import { createFileRoute, Outlet } from "@tanstack/react-router";
import { requireSignedIn } from "../../modules/auth/web";
import { ProfileHost } from "../../modules/household/web";
import { TaskFormHost } from "../../modules/tasks/web";
import { AppShell } from "../components/ui/AppShell";
import { TabBar } from "../components/ui/TabBar";

/** Layout sans segment d'URL : les 4 onglets (et le catalogue) partagent la coquille, sous session. */
export const Route = createFileRoute("/_app")({
  // `?profil` ouvre la sheet du profil, par-dessus n'importe quel onglet ; `?membre=<id>`, la fiche
  // d'un membre (depuis le Foyer) ; `?tache=nouvelle` ou `?tache=<id>`, le formulaire de tâche.
  validateSearch: (
    search: Record<string, unknown>,
  ): { profil?: true; membre?: string; tache?: string; reglages?: true } => ({
    ...(search["profil"] === undefined ? {} : { profil: true as const }),
    ...(typeof search["membre"] === "string" && search["membre"].length > 0
      ? { membre: search["membre"] }
      : {}),
    ...(typeof search["tache"] === "string" && search["tache"].length > 0
      ? { tache: search["tache"] }
      : {}),
    ...(search["reglages"] === undefined ? {} : { reglages: true as const }),
  }),
  beforeLoad: ({ context }) => requireSignedIn(context.queryClient),
  component: AppLayout,
});

function AppLayout() {
  return (
    <AppShell tabBar={<TabBar />}>
      <Outlet />
      <ProfileHost />
      <TaskFormHost />
    </AppShell>
  );
}
