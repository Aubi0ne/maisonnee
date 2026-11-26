import { createFileRoute } from "@tanstack/react-router";
import { AgendaScreen } from "../../../modules/agenda/web";

export const Route = createFileRoute("/_app/agenda")({
  component: AgendaScreen,
});
