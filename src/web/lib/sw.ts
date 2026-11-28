// Service worker de la PWA (vite-plugin-pwa, stratégie `injectManifest`, build : `/sw.js`).
//
// Il ne précharge que le shell (index.html, bundles JS et CSS, icônes) pour que l'app s'ouvre
// instantanément, et ne touche à AUCUNE requête `/api/*` : ni cache, ni interception. Les données
// hors ligne viennent en vague 4, les notifications en vague 3.
import {
  createHandlerBoundToURL,
  precacheAndRoute,
  cleanupOutdatedCaches,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare global {
  interface Window {
    /** Injecté au build : la liste des fichiers du shell avec leur révision. */
    __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
  }
}

// Les types DOM ne connaissent pas la portée d'un service worker : seul ce dont on se sert.
type ExtendableLike = { waitUntil: (promise: Promise<unknown>) => void };
const worker = self as unknown as {
  skipWaiting: () => Promise<void>;
  clients: { claim: () => Promise<void> };
  addEventListener: (
    type: "install" | "activate",
    listener: (event: ExtendableLike) => void,
  ) => void;
};

precacheAndRoute(self["__WB_MANIFEST"]);
cleanupOutdatedCaches();

// Navigation hors fichier et hors API : le shell (la PWA est une SPA). `/api` et les chemins avec
// extension (`/sw.js`, `/manifest.webmanifest`…) vont toujours au réseau.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/api(\/|$)/, /\/[^/?]+\.[^/]+$/],
  }),
);

// Une nouvelle version prend la main dès son installation : l'app ne reste pas bloquée sur un
// ancien shell, tant qu'un onglet ou l'app installée reste ouverte (iOS ne ferme presque jamais).
worker.addEventListener("install", (event) => event.waitUntil(worker.skipWaiting()));
worker.addEventListener("activate", (event) => event.waitUntil(worker.clients.claim()));
