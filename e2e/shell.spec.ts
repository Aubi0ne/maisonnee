import { expect, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { demoBaseUrl, signedInTest as test } from "./session";

// Sous la garde de session : le navigateur est connecté comme Alex sur l'instance `demo`.
test.use({ baseURL: demoBaseUrl });

const tabs = [
  { label: fr.tabs.today, path: "/", title: fr.today.title },
  { label: fr.tabs.tasks, path: "/taches", title: fr.tasks.title },
  { label: fr.tabs.agenda, path: "/agenda", title: fr.agenda.title },
  { label: fr.tabs.household, path: "/foyer", title: fr.household.title },
] as const;

const tabBar = (page: Page) => page.getByRole("navigation", { name: fr.tabs.label });
const tab = (page: Page, label: string) => tabBar(page).getByRole("link", { name: label });

async function expectActiveTab(page: Page, active: (typeof tabs)[number]) {
  await expect(page.getByRole("heading", { level: 1, name: active.title })).toBeVisible();
  for (const t of tabs) {
    if (t === active) await expect(tab(page, t.label)).toHaveAttribute("aria-current", "page");
    else await expect(tab(page, t.label)).not.toHaveAttribute("aria-current");
  }
}

test("l'app s'ouvre sur Aujourd'hui", async ({ page }) => {
  await page.goto("/");

  await expectActiveTab(page, tabs[0]);
});

test("naviguer via la barre d'onglets change l'URL et l'onglet actif", async ({ page }) => {
  await page.goto("/");

  for (const t of [tabs[1], tabs[2], tabs[3], tabs[0]]) {
    await tab(page, t.label).click();
    await expect(page).toHaveURL((url) => url.pathname === t.path);
    await expectActiveTab(page, t);
  }
});

test("un lien profond sélectionne le bon onglet", async ({ page }) => {
  for (const t of tabs.slice(1)) {
    await page.goto(t.path);
    await expectActiveTab(page, t);
  }
});

test("le grand titre se compacte au scroll puis reprend sa forme en haut", async ({ page }) => {
  // Les onglets vides ne défilent pas : le catalogue (long) porte le même LargeTitle.
  await page.goto("/_catalogue");
  const largeTitle = page.getByRole("heading", { level: 1, name: fr.catalogue.title });
  const compactBar = page.locator('[data-slot="large-title-bar"]');
  const compactTitle = compactBar.getByText(fr.catalogue.title);
  await expect(largeTitle).toBeVisible();
  await expect(compactTitle).toBeHidden();

  await page.mouse.wheel(0, 600);
  await expect(compactBar).toHaveAttribute("data-compact", "true");
  await expect(compactTitle).toBeVisible();
  await expect(compactTitle).toBeInViewport();

  await page.mouse.wheel(0, -2000);
  await expect(compactBar).toHaveAttribute("data-compact", "false");
  await expect(compactTitle).toBeHidden();
  await expect(largeTitle).toBeInViewport();
});
