import { createFileRoute } from "@tanstack/react-router";
import { JoinScreen } from "../../modules/invitation/web";

/** Pas de garde de session : l'écran dit lui-même « Tu fais déjà partie d'un foyer » si besoin. */
export const Route = createFileRoute("/rejoindre")({
  component: JoinScreen,
});
