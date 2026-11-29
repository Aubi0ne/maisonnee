import { expect, test } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { demoBaseUrl } from "./session";

test("une route inconnue retombe sur la PWA", async ({ page }) => {
  await page.goto("/une/route/profonde");

  await expect(page.getByRole("heading", { level: 1, name: fr.notFound.title })).toBeVisible();
});

test("l'API répond ok avec l'horloge figée", async ({ request }) => {
  if (!demoBaseUrl) {
    throw new Error("Instance demo absente : lancer via `bun run e2e` (scripts/with-server.ts).");
  }
  const emptyRes = await request.get("/api/health");
  const demoRes = await request.get(new URL("/api/health", demoBaseUrl).href);

  expect(emptyRes.status()).toBe(200);
  expect(await emptyRes.json()).toEqual({ status: "ok", db: "ok", frozenClock: true });
  expect(demoRes.status()).toBe(200);
  expect(await demoRes.json()).toEqual({ status: "ok", db: "ok", frozenClock: true });
});
