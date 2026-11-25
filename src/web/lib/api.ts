import { hc } from "hono/client";
import type { AppType } from "../../server/app";

/** Client RPC typé par le serveur (ADR 0001) : `api.health.$get()`. */
export const api = hc<AppType>(window.location.origin).api;
