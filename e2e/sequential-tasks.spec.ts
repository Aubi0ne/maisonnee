import { expect, type Locator, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { taskFormBaseUrl, taskFormTest as test } from "./session";

// Alex, connecté sur l'instance `tasks` (mêmes membres que la démo, sans tâche) : ces parcours
// créent leurs routines séquentielles sans changer les listes observées par les captures.
test.use({ baseURL: taskFormBaseUrl });

const fields = fr.taskForm.fields;
const sheet = (page: Page) => page.getByRole("dialog", { name: fr.taskSheet.title });
const toast = (page: Page) => page.getByRole("status", { name: fr.toast.region });

async function openNewTask(page: Page): Promise<Locator> {
  await page.goto("/");
  await page.getByRole("button", { name: fr.tasks.newTask }).click();
  const dialog = page.getByRole("dialog", { name: fr.taskForm.createTitle });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function createSequential(page: Page, title: string, secondOwner: string): Promise<void> {
  const dialog = await openNewTask(page);
  await dialog.getByLabel(fields.title).fill(title);
  await dialog.getByRole("button", { name: fields.lessiveTemplate }).click();
  await dialog
    .getByRole("radiogroup", { name: `${fields.stepOwner} 2` })
    .getByRole("radio", { name: secondOwner })
    .click();
  await dialog.getByRole("switch", { name: fields.maxDelayToggle }).click();
  await dialog.getByRole("button", { name: fr.taskForm.save }).click();
  await expect(toast(page)).toContainText(fr.taskForm.saved);
}

const ring = (page: Page, done: number, total: number) =>
  page.getByRole("img", { name: fr.stepRing.label(done, total) });

test("créer une routine depuis le modèle Lessive, valider une étape puis annuler depuis le toast", async ({
  page,
}) => {
  await createSequential(page, "Lessive du lundi", "Alex");

  const action = page.getByRole("button", { name: fr.today.complete("Lessive du lundi") });
  await expect(action).toBeVisible();
  await expect(ring(page, 0, 3)).toBeVisible();

  await action.click();
  await expect(ring(page, 1, 3)).toBeVisible();
  await expect(toast(page)).toContainText(
    fr.today.stepChecked("Lessive du lundi", "Corbeille → machine"),
  );

  await toast(page).getByRole("button", { name: fr.common.undo }).click();
  await expect(ring(page, 0, 3)).toBeVisible();
});

test("valider la dernière étape range la routine dans Fait aujourd'hui, puis décocher depuis la fiche la rouvre", async ({
  page,
}) => {
  await createSequential(page, "Lessive complète", "Alex");
  const action = page.getByRole("button", { name: fr.today.complete("Lessive complète") });

  await action.click();
  await expect(ring(page, 1, 3)).toBeVisible();
  await action.click();
  await expect(ring(page, 2, 3)).toBeVisible();
  await action.click();

  const cancel = page.getByRole("button", { name: fr.today.cancel("Lessive complète") });
  await expect(cancel).toBeVisible({ timeout: 10_000 });

  await page.getByRole("button", { name: fr.taskList.open("Lessive complète") }).click();
  const fiche = sheet(page);
  await expect(fiche).toBeVisible();
  await expect(fiche.getByText(fr.taskSheet.stepCount(3, 3))).toBeVisible();
  await fiche.getByRole("button", { name: fr.taskSheet.stepUncheck("Étendre") }).click();

  await expect(fiche.getByText(fr.taskSheet.stepCount(1, 3))).toBeVisible();
  await fiche.getByRole("button", { name: fr.taskSheet.close }).click();
  await expect(action).toBeVisible();
  await expect(ring(page, 1, 3)).toBeVisible();
  await expect(cancel).toHaveCount(0);
});

test("pendant un cycle, la portée Moi suit l'owner de l'étape en cours ; Foyer la montre à tous", async ({
  page,
}) => {
  await createSequential(page, "Lessive de Sam", "Sam");
  const action = page.getByRole("button", { name: fr.today.complete("Lessive de Sam") });
  await expect(action).toBeVisible();
  await action.click();
  await expect(ring(page, 1, 3)).toBeVisible();

  // « Étendre » appartient à Sam : la routine quitte « Moi » mais reste dans « Foyer ».
  const row = page.getByRole("button", { name: fr.taskList.open("Lessive de Sam") });
  await expect(row).toHaveCount(0);
  await page.getByRole("radio", { name: fr.tabs.household }).click();
  await expect(row).toBeVisible();
});
