import { expect, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { demoBaseUrl, signedInTest as test } from "./session";

// Alex, connecté sur l'instance `demo` (fuseau Europe/Paris, horloge figée au mardi 24 novembre).
test.use({ baseURL: demoBaseUrl });

const scope = (page: Page, label: string) => page.getByRole("radio", { name: label });
const complete = (page: Page, title: string) =>
  page.getByRole("button", { name: fr.today.complete(title) });
const completeEarly = (page: Page, title: string) =>
  page.getByRole("button", { name: fr.today.completeEarly(title) });
const cancel = (page: Page, title: string) =>
  page.getByRole("button", { name: fr.today.cancel(title) });

test("Aujourd'hui affiche la date du foyer et bascule entre Moi et Foyer", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: fr.today.title })).toBeVisible();
  await expect(page.getByText("Mardi 24 novembre")).toBeVisible();
  // Moi par défaut : les tâches d'Alex, pas celle de Sam, et pas d'avatar d'owner sur les lignes.
  await expect(page.getByText("Lancer le Roomba")).toBeVisible();
  await expect(page.getByText("Réparer le vélo")).toHaveCount(0);
  await expect(page.getByRole("img", { name: "Sam" })).toHaveCount(0);

  await scope(page, fr.tabs.household).click();
  await expect(page.getByText("Réparer le vélo")).toBeVisible();
  await expect(page.getByRole("img", { name: "Sam" })).toHaveCount(1);
  // Une ponctuelle terminée hier ne traîne pas dans Aujourd'hui.
  await expect(page.getByText("Récupérer le colis")).toHaveCount(0);

  await scope(page, "Moi").click();
  await expect(page.getByText("Réparer le vélo")).toHaveCount(0);
  await expect(page.getByRole("img", { name: "Sam" })).toHaveCount(0);
});

test("valider une tâche puis « Annuler » dans le toast restaure l'état exact", async ({ page }) => {
  await page.goto("/");
  const roomba = complete(page, "Lancer le Roomba");
  await expect(page.getByText("2 faites sur 6")).toBeVisible();
  await expect(roomba).toBeVisible();

  await roomba.click();
  await expect(cancel(page, "Lancer le Roomba")).toBeVisible();
  await expect(page.getByText("3 faites sur 6")).toBeVisible();

  const toast = page.getByRole("status", { name: fr.toast.region });
  await expect(toast.getByRole("button", { name: fr.common.undo })).toBeVisible();
  await toast.getByRole("button", { name: fr.common.undo }).click();

  await expect(roomba).toBeVisible();
  await expect(page.getByText("2 faites sur 6")).toBeVisible();
});

test("valider depuis Demain la fait passer dans Fait aujourd'hui, puis un tap annule", async ({
  page,
}) => {
  await page.goto("/");
  const early = completeEarly(page, "Courses (Jow)");
  await expect(early).toBeVisible();

  await early.click();
  const done = cancel(page, "Courses (Jow)");
  await expect(done).toBeVisible();
  await expect(early).toHaveCount(0);

  await done.click();
  await expect(early).toBeVisible();
  await expect(done).toHaveCount(0);
});

test("« Fait aujourd'hui » est dépliée par défaut et se replie au tap sur l'en-tête", async ({
  page,
}) => {
  await page.goto("/");
  const toggle = page.getByRole("button", { name: fr.today.sections.done });
  const dishes = cancel(page, "Vaisselle du midi");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(dishes).toBeVisible();

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(dishes).toBeHidden();

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(dishes).toBeVisible();
});

async function swipeRight(
  page: Page,
  box: { x: number; y: number; width: number; height: number },
  distance: number,
) {
  const startX = box.x + 48;
  const y = box.y + box.height / 2;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(startX + distance, y, { steps: 10 });
  await page.mouse.up();
}

test("un glissement vers la droite valide au-delà du seuil et ignore un swipe court", async ({
  page,
}) => {
  await page.goto("/");
  const roomba = complete(page, "Lancer le Roomba");
  await expect(roomba).toBeVisible();
  const box = await roomba.boundingBox();
  if (!box) throw new Error("ligne Lancer le Roomba sans boîte");

  // Un glissement court (< 64 px) n'est pas une validation.
  await swipeRight(page, box, 24);
  await expect(roomba).toBeVisible();
  await expect(cancel(page, "Lancer le Roomba")).toHaveCount(0);

  // Un glissement franc (≥ 64 px) valide et ouvre le toast « Annuler ».
  await swipeRight(page, box, 84);
  await expect(cancel(page, "Lancer le Roomba")).toBeVisible();

  const toast = page.getByRole("status", { name: fr.toast.region });
  await toast.getByRole("button", { name: fr.common.undo }).click();
  await expect(roomba).toBeVisible();
});

test("Aujourd'hui fonctionne via le polyfill lorsque Temporal est absent du navigateur", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Reflect.deleteProperty(globalThis, "Temporal");
  });

  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: fr.today.title })).toBeVisible();
  await expect(page.getByText("Mardi 24 novembre")).toBeVisible();
  await expect(page.getByText("Lancer le Roomba")).toBeVisible();
  expect(await page.evaluate(() => typeof globalThis.Temporal)).toBe("object");
  expect(errors).toEqual([]);
});
