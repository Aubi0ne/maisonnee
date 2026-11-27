import { Hono } from "hono";
import { serveStatic } from "hono/bun";
import { authRoutes, originGuard } from "../modules/auth/server";
import type { Clock } from "../modules/clock";
import type { Storage } from "../modules/storage/server";

export type AppDeps = {
  readonly storage: Storage;
  readonly clock: Clock;
  /** Identifiant de la partie de confiance WebAuthn (`RP_ID`). */
  readonly rpId: string;
  /** Origine exacte de l'app (`ORIGIN`) : WebAuthn et garde CSRF. */
  readonly origin: string;
  /** Dossier de la PWA buildée (`dist/web`) à servir hors `/api` ; absent en dev (Vite s'en charge). */
  readonly webRoot?: string | undefined;
};

function apiRoutes(deps: AppDeps) {
  const { storage, origin } = deps;
  return new Hono()
    .use(originGuard(origin))
    .get("/health", (c) =>
      storage.isAvailable()
        ? c.json({ status: "ok", db: "ok" } as const, 200)
        : c.json({ status: "error", db: "error" } as const, 503),
    )
    .route("/", authRoutes(deps));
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
    app.use("*", serveStatic({ root: deps.webRoot }));
    app.get("*", serveStatic({ root: deps.webRoot, path: "index.html" }));
  }

  return app;
}

export type AppType = ReturnType<typeof createApp>;
