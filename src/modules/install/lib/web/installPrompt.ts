import { useSyncExternalStore } from "react";

/** L'événement Chromium `beforeinstallprompt` (absent des types DOM). */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferred: BeforeInstallPromptEvent | null = null;
let listening = false;
const listeners = new Set<() => void>();

function publish(next: BeforeInstallPromptEvent | null) {
  deferred = next;
  for (const listener of listeners) listener();
}

/**
 * À appeler dès le démarrage de l'app : Chromium n'émet `beforeinstallprompt` qu'une fois, souvent
 * bien avant que le membre n'arrive sur `/installer`. On garde l'événement pour l'ouvrir au tap.
 */
export function captureInstallPrompt(): void {
  if (listening) return;
  listening = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    publish(event as BeforeInstallPromptEvent);
  });
  window.addEventListener("appinstalled", () => publish(null));
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** `true` quand le navigateur propose l'invite d'installation native. */
export function useCanPromptInstall(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => deferred !== null,
    () => false,
  );
}

/** Ouvre l'invite native ; `true` si la personne a accepté. L'événement ne sert qu'une fois. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (!event) return false;
  publish(null);
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome === "accepted";
}

/** App déjà lancée depuis l'écran d'accueil (`display-mode: standalone`, ou `navigator.standalone` sur iOS). */
export function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia("(display-mode: standalone)").matches;
}
