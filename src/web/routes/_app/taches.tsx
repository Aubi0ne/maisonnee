import { createFileRoute } from "@tanstack/react-router";
import { TasksScreen, validateTaskSheetSearch } from "../../../modules/tasks/web";

// `?fiche=<id>` ouvre la fiche tâche ; `?tache=…`, le formulaire.
export const Route = createFileRoute("/_app/taches")({
  validateSearch: validateTaskSheetSearch,
  component: TasksScreen,
});
