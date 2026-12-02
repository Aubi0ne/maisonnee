import { expect, type Locator, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { taskFormBaseUrl, taskFormTest as test } from "./session";

// Alex, connecté sur l'instance `tasks` (mêmes membres que la démo, sans tâche) : les créations de
// ce parcours ne changent pas les listes d'Aujourd'hui observées par les autres tests.
test.use({ baseURL: taskFormBaseUrl });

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
    page.getByRole("button", { name: fr.today.complete("Aérer le salon"), exact: true }),
  ).toBeVisible();
});

test("une routine prévue un mercredi apparaît dans Demain, jamais dans À faire", async ({
  page,
}) => {
  const dialog = await openNewTask(page);
  await dialog.getByLabel(fields.title).fill("Sortir le compost");
  await dialog.getByRole("radio", { name: "Jours", exact: true }).click();
  await dialog.getByRole("button", { name: "mercredi" }).click();

  await save(page, dialog);

  const early = page.getByRole("button", { name: fr.today.completeEarly("Sortir le compost") });
  await expect(early).toBeVisible();
  await expect(
    page.getByRole("button", { name: fr.today.complete("Sortir le compost"), exact: true }),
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
    page.getByRole("button", { name: fr.today.complete("Routine sans règle"), exact: true }),
  ).toHaveCount(0);
});

test("créer une ponctuelle avec une échéance", async ({ page }) => {
  const dialog = await openNewTask(page);
  await dialog.getByLabel(fields.title).fill("Ramener les bouteilles");
  await dialog.getByRole("radio", { name: "Ponctuelle" }).click();
  await dialog.getByLabel(fields.dueDate).fill("2026-11-24");

  await save(page, dialog);

  await expect(
    page.getByRole("button", { name: fr.today.complete("Ramener les bouteilles"), exact: true }),
  ).toBeVisible();
});

test("modifier une tâche existante, sans pouvoir changer son type", async ({ page }) => {
  // L'instance `tasks` part sans tâche : on en crée une pour l'exercice d'édition.
  const created = await openNewTask(page);
  await created.getByLabel(fields.title).fill("Réparer le vélo");
  await created.getByRole("radio", { name: "Ponctuelle" }).click();
  await created.getByLabel(fields.dueDate).fill("2026-11-24");
  await save(page, created);

  await page.goto("/taches");
  await page.getByRole("button", { name: fr.taskList.open("Réparer le vélo") }).click();
  await page
    .getByRole("dialog", { name: fr.taskSheet.title })
    .getByRole("button", { name: fr.taskSheet.edit })
    .click();

  const dialog = page.getByRole("dialog", { name: fr.taskForm.editTitle });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("radiogroup", { name: fields.type })).toHaveCount(0);

  await dialog.getByLabel(fields.title).fill("Réparer le vélo de Sam");
  await save(page, dialog);

  await expect(page.getByText("Réparer le vélo de Sam")).toBeVisible();
});

test("le sélecteur d'emoji s'ouvre sans déborder et Échap ne ferme que lui", async ({ page }) => {
  const dialog = await openNewTask(page);
  const trigger = dialog.getByRole("button", { name: fr.emoji.choose("🧺") });
  await trigger.click();
  const grid = dialog.getByRole("group", { name: fr.emoji.gridLabel });
  await expect(grid).toBeVisible();

  const box = await grid.boundingBox();
  if (!box) throw new Error("grille d'emoji sans boîte");
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(393);

  // La ligne icône + titre garde sa largeur et reste au-dessus du panneau.
  const titleBox = await dialog.getByLabel(fields.title).boundingBox();
  expect(titleBox?.width ?? 0).toBeGreaterThan(120);
  expect(titleBox?.y ?? 0).toBeLessThan(box.y);

  // Cibles de catégories ≥ 44 px (WCAG 2.2 AA).
  const categoryBox = await dialog.getByRole("button", { name: "Maison" }).boundingBox();
  expect(categoryBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  // Échap juste après l'ouverture : le focus est encore sur le déclencheur.
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(grid).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(trigger).toBeFocused();

  // Rouverte : Échap depuis un emoji ferme aussi le seul sélecteur.
  await trigger.click();
  await expect(grid).toBeVisible();
  await dialog.getByRole("button", { name: fr.profile.avatar.emoji("🏠") }).click();
  const selected = dialog.getByRole("button", { name: fr.emoji.choose("🏠") });
  await expect(selected).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(grid).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(selected).toBeFocused();
});
