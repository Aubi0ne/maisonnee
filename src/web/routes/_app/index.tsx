import { createFileRoute } from "@tanstack/react-router";
import { TodayScreen, validateTaskSheetSearch } from "../../../modules/tasks/web";

// `?fiche=<id>` ouvre la fiche tâche ; `?tache=…`, le formulaire.
export const Route = createFileRoute("/_app/")({
  validateSearch: validateTaskSheetSearch,
  component: TodayScreen,
});
