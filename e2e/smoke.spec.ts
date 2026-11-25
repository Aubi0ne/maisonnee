import { expect, test } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";

test("l'accueil s'affiche", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: fr.app.name })).toBeVisible();
  await expect(page.getByText(fr.home.tagline)).toBeVisible();
});

test("une route inconnue retombe sur la PWA", async ({ page }) => {
  await page.goto("/une/route/profonde");

  await expect(page.getByRole("heading", { level: 1, name: fr.notFound.title })).toBeVisible();
});

test("l'API répond ok", async ({ request }) => {
  const res = await request.get("/api/health");

  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: "ok", db: "ok" });
});
