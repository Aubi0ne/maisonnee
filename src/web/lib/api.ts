import { hc } from "hono/client";
import type { AppType } from "../../server/app";

let sessionLost: (() => void) | undefined;

/**
 * Appelée quand le serveur répond 401 hors connexion, `GET /api/me` compris. À elle de savoir si
 * une session était active (le membre a été retiré, ou sa session a expiré) ou si l'appareil n'en
 * avait pas. Une seule fonction, posée au démarrage par `main.tsx`.
 */
export function onSessionLost(handler: () => void): void {
  sessionLost = handler;
}

/** Les 401 de la connexion (passkey inconnue…) ne disent rien d'une session perdue. */
const isSignIn = (url: URL): boolean => url.pathname.startsWith("/api/auth/");

async function fetchWatchingSession(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status === 401) {
    const url = new URL(
      typeof input === "string" || input instanceof URL ? input : input.url,
      window.location.origin,
    );
    if (!isSignIn(url)) sessionLost?.();
  }
  return response;
}

const fetchApi: typeof fetch = Object.assign(fetchWatchingSession, {
  preconnect: (url: string | URL) => fetch.preconnect(url),
});

/** Client RPC typé par le serveur (ADR 0001) : `api.health.$get()`. */
export const api = hc<AppType>(window.location.origin, { fetch: fetchApi }).api;
