import { createFileRoute } from "@tanstack/react-router";
import { HouseholdScreen } from "../../../modules/household/web";

export const Route = createFileRoute("/_app/foyer")({
  component: HouseholdScreen,
});
