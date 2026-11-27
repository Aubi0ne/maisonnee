import { createFileRoute } from "@tanstack/react-router";
import {
  CreateHouseholdScreen,
  redirectIfSignedIn,
  requireEmptyInstance,
} from "../../modules/auth/web";

export const Route = createFileRoute("/creer-foyer")({
  beforeLoad: async ({ context }) => {
    await redirectIfSignedIn(context.queryClient);
    await requireEmptyInstance(context.queryClient);
  },
  component: CreateHouseholdScreen,
});
