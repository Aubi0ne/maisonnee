import { createFileRoute } from "@tanstack/react-router";
import { TodayScreen } from "../../../modules/tasks/web";

export const Route = createFileRoute("/_app/")({
  component: TodayScreen,
});
