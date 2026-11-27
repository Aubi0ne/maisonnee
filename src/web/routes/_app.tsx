import { createFileRoute, Outlet } from "@tanstack/react-router";
import { requireSignedIn } from "../../modules/auth/web";
import { AppShell } from "../components/ui/AppShell";
import { TabBar } from "../components/ui/TabBar";

/** Layout sans segment d'URL : les 4 onglets (et le catalogue) partagent la coquille, sous session. */
export const Route = createFileRoute("/_app")({
  beforeLoad: ({ context }) => requireSignedIn(context.queryClient),
  component: AppLayout,
});

function AppLayout() {
  return (
    <AppShell tabBar={<TabBar />}>
      <Outlet />
    </AppShell>
  );
}
