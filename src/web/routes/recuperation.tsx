import { createFileRoute } from "@tanstack/react-router";
import { RecoveryScreen } from "../../modules/recovery/web";

/** Pas de garde de session : l'écran dit lui-même « Déconnecte-toi d'abord » si besoin. */
export const Route = createFileRoute("/recuperation")({
  component: RecoveryScreen,
});
