import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { serveStatic } from "hono/bun";
import type { Clock } from "./clock";
import type { Db } from "./db/client";

export type AppDeps = {
  db: Db;
  clock: Clock;
  /** Dossier de la PWA buildée (`dist/web`) à servir hors `/api` ; absent en dev (Vite s'en charge). */
  webRoot?: string;
};

function apiRoutes({ db }: AppDeps) {
  return new Hono().get("/health", (c) => {
    try {
      db.get(sql`select 1`);
    } catch {
      return c.json({ status: "error", db: "error" } as const, 503);
    }
    return c.json({ status: "ok", db: "ok" } as const, 200);
  });
}

/** Application Hono : API sous `/api` et, si `webRoot` est fourni, la PWA (fallback SPA). */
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
