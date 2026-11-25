import { createFileRoute } from "@tanstack/react-router";
import { HouseholdScreen } from "../../features/household/HouseholdScreen";

export const Route = createFileRoute("/_app/foyer")({
  component: HouseholdScreen,
});
