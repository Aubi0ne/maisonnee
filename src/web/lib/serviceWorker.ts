/**
 * Enregistre le service worker (`sw.ts`) en production uniquement : en dev, un shell mis en cache
 * masquerait les modifications de Vite. Au chargement (`load`) pour ne pas disputer le réseau au
 * premier rendu.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    // Un échec (navigateur restrictif, mode privé) n'empêche pas d'utiliser l'app.
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  });
}
