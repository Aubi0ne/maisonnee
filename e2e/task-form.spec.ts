import { expect, type Locator, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { demoBaseUrl, signedInTest as test } from "./session";

// Alex, connecté sur l'instance `demo` (fuseau Europe/Paris, horloge figée au mardi 24 novembre).
test.use({ baseURL: demoBaseUrl });

const fields = fr.taskForm.fields;

async function openNewTask(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: fr.tasks.newTask }).click();
  const dialog = page.getByRole("dialog", { name: fr.taskForm.createTitle });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function save(page: Page, dialog: Locator) {
  await dialog.getByRole("button", { name: fr.taskForm.save }).click();
  await expect(page.getByRole("status", { name: fr.toast.region })).toContainText(
    fr.taskForm.saved,
  );
}

test("créer une routine à délai max seul la fait apparaître immédiatement dans À faire", async ({
  page,
}) => {
  const dialog = await openNewTask(page);
  await dialog.getByLabel(fields.title).fill("Aérer le salon");
  await dialog.getByRole("switch", { name: fields.maxDelayToggle }).click();

  await save(page, dialog);

  await expect(
    page.getByRole("button", { name: fr.today.complete("Aérer le salon") }),
  ).toBeVisible();
});

test("une routine prévue un mercredi apparaît dans Demain, jamais dans À faire", async ({
  page,
}) => {
  const dialog = await openNewTask(page);
  await dialog.getByLabel(fields.title).fill("Sortir le compost");
  await dialog.getByRole("radio", { name: "Jours" }).click();
  await dialog.getByRole("button", { name: "mercredi" }).click();

  await save(page, dialog);

  const early = page.getByRole("button", { name: fr.today.completeEarly("Sortir le compost") });
  await expect(early).toBeVisible();
  await expect(
    page.getByRole("button", { name: fr.today.complete("Sortir le compost") }),
  ).toHaveCount(0);
});

test("refuser une routine sans rythme ni délai max avec un message clair", async ({ page }) => {
  const dialog = await openNewTask(page);
  await dialog.getByLabel(fields.title).fill("Routine sans règle");
  await dialog.getByRole("button", { name: fr.taskForm.save }).click();

  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(fr.taskForm.errors.schedule)).toBeVisible();

  await dialog.getByRole("button", { name: fr.common.cancel }).click();
  await expect(
    page.getByRole("button", { name: fr.today.complete("Routine sans règle") }),
  ).toHaveCount(0);
});

test("créer une ponctuelle avec une échéance", async ({ page }) => {
  const dialog = await openNewTask(page);
  await dialog.getByLabel(fields.title).fill("Ramener les bouteilles");
  await dialog.getByRole("radio", { name: "Ponctuelle" }).click();
  await dialog.getByLabel(fields.dueDate).fill("2026-11-24");

  await save(page, dialog);

  await expect(
    page.getByRole("button", { name: fr.today.complete("Ramener les bouteilles") }),
  ).toBeVisible();
});

test("modifier une tâche existante, sans pouvoir changer son type", async ({ page }) => {
  await page.goto("/taches");
  await page.getByRole("button", { name: fr.tasks.edit("Réparer le vélo") }).click();

  const dialog = page.getByRole("dialog", { name: fr.taskForm.editTitle });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("radiogroup", { name: fields.type })).toHaveCount(0);

  await dialog.getByLabel(fields.title).fill("Réparer le vélo de Sam");
  await save(page, dialog);

  await expect(page.getByText("Réparer le vélo de Sam")).toBeVisible();
});
