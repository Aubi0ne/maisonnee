import { Hono, type Context } from "hono";
import { serveStatic } from "hono/bun";
import { compress } from "hono/compress";
import { authRoutes, originGuard } from "../modules/auth/server";
import type { Clock } from "../modules/clock";
import { invitationRoutes } from "../modules/invitation/server";
import { recoveryRoutes } from "../modules/recovery/server";
import type { Storage } from "../modules/storage/server";
import { tasksRoutes } from "../modules/tasks/server";

export type AppDeps = {
  readonly storage: Storage;
  readonly clock: Clock;
  /** Identifiant de la partie de confiance WebAuthn (`RP_ID`). */
  readonly rpId: string;
  /** Origine exacte de l'app (`ORIGIN`) : WebAuthn et garde CSRF. */
  readonly origin: string;
  /** Dossier de la PWA buildée (`dist/web`) à servir hors `/api` ; absent en dev (Vite s'en charge). */
  readonly webRoot?: string | undefined;
  /** Signale une horloge figée sur `/api/health` (ADR 0016). */
  readonly frozenClock?: boolean | undefined;
};

function apiRoutes(deps: AppDeps) {
  const { storage, origin, frozenClock } = deps;
  return new Hono()
    .use(originGuard(origin))
    .get("/health", (c) => {
      if (!storage.isAvailable()) return c.json({ status: "error", db: "error" } as const, 503);
      return frozenClock
        ? c.json({ status: "ok", db: "ok", frozenClock: true } as const, 200)
        : c.json({ status: "ok", db: "ok" } as const, 200);
    })
    .route("/", authRoutes(deps))
    .route("/", invitationRoutes(deps))
    .route("/", recoveryRoutes(deps))
    .route("/", tasksRoutes(deps));
}

/** Un chemin d'asset (`/assets/…` ou segment final avec extension), pas une route de la PWA. */
function isFilePath(path: string): boolean {
  return path.startsWith("/assets/") || /\.[^/]+$/.test(path);
}

/**
 * Un asset porte un hash dans son nom : il ne change jamais. Le shell et le service worker, eux, sont
 * revalidés à chaque chargement : c'est ainsi qu'une nouvelle version est détectée.
 */
function setCacheControl(path: string, c: Context): void {
  if (c.req.path.startsWith("/assets/")) {
    c.header("Cache-Control", "public, max-age=31536000, immutable");
  } else if (path.endsWith("/sw.js") || path.endsWith("index.html")) {
    c.header("Cache-Control", "no-cache");
  }
}

/**
 * Application Hono : API sous `/api` (routes des modules, ADR 0012) et, si `webRoot` est fourni,
 * la PWA (fallback SPA).
 */
export function createApp(deps: AppDeps) {
  const app = new Hono().route("/api", apiRoutes(deps));

  // Hors chaîne : ne fait pas partie du contrat typé `AppType`.
  app.all("/api/*", (c) => c.json({ error: "not_found" } as const, 404));

  if (deps.webRoot) {
    // Après `/api` : seuls les fichiers statiques passent par la compression.
    app.use("*", compress());
    app.use("*", serveStatic({ root: deps.webRoot, onFound: setCacheControl }));
    // Seuls les chemins de navigation retombent sur le shell : un asset introuvable doit échouer
    // (404), sinon le navigateur ou le service worker prendrait du HTML pour un script.
    app.get("*", (c, next) => (isFilePath(c.req.path) ? c.notFound() : next()));
    app.get("*", serveStatic({ root: deps.webRoot, path: "index.html", onFound: setCacheControl }));
  }

  return app;
}

export type AppType = ReturnType<typeof createApp>;
