import { createFileRoute } from "@tanstack/react-router";
import { AgendaScreen } from "../../features/agenda/AgendaScreen";

export const Route = createFileRoute("/_app/agenda")({
  component: AgendaScreen,
});
