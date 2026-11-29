import { hc } from "hono/client";
import type { AppType } from "../../server/app";

let sessionLost: (() => void) | undefined;

/**
 * Appelée quand le serveur répond 401 hors connexion : la session n'existe plus (le membre a été
 * retiré, ou sa session a expiré). Une seule fonction, posée au démarrage par `main.tsx`.
 */
export function onSessionLost(handler: () => void): void {
  sessionLost = handler;
}

/** `GET /api/me` répond 401 « pas de session » en temps normal, et la connexion elle-même aussi. */
function isSessionProbe(url: URL, method: string): boolean {
  return (url.pathname === "/api/me" && method === "GET") || url.pathname.startsWith("/api/auth/");
}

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
    if (!isSessionProbe(url, init?.method ?? "GET")) sessionLost?.();
  }
  return response;
}

const fetchApi: typeof fetch = Object.assign(fetchWatchingSession, {
  preconnect: (url: string | URL) => fetch.preconnect(url),
});

/** Client RPC typé par le serveur (ADR 0001) : `api.health.$get()`. */
export const api = hc<AppType>(window.location.origin, { fetch: fetchApi }).api;
