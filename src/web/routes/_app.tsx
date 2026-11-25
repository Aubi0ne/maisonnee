import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AppShell } from "../components/ui/AppShell";
import { TabBar } from "../components/ui/TabBar";

/** Layout sans segment d'URL : les 4 onglets (et le catalogue) partagent la coquille. */
export const Route = createFileRoute("/_app")({
  component: AppLayout,
});

function AppLayout() {
  return (
    <AppShell tabBar={<TabBar />}>
      <Outlet />
    </AppShell>
  );
}
