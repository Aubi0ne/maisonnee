import { createFileRoute } from "@tanstack/react-router";
import { TasksScreen } from "../../../modules/tasks/web";

export const Route = createFileRoute("/_app/taches")({
  component: TasksScreen,
});
