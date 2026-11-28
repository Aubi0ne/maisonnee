import { createFileRoute } from "@tanstack/react-router";
import { requireSignedIn } from "../../modules/auth/web";
import { InstallScreen, redirectIfInstalled } from "../../modules/install/web";

export const Route = createFileRoute("/installer")({
  beforeLoad: async ({ context }) => {
    await requireSignedIn(context.queryClient);
    redirectIfInstalled();
  },
  component: InstallScreen,
});
