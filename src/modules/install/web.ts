/** Installation sur l'écran d'accueil : écran `/installer`, capture de l'invite native. */
import { redirect } from "@tanstack/react-router";
import { isStandalone } from "./lib/web/installPrompt";

export { InstallScreen } from "./lib/web/InstallScreen";
export { captureInstallPrompt } from "./lib/web/installPrompt";

/** Garde de `/installer` : l'app est déjà installée (lancée depuis l'écran d'accueil), on passe. */
export function redirectIfInstalled(): void {
  if (isStandalone()) throw redirect({ to: "/", replace: true });
}
