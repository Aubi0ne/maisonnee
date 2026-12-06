import { expect, type Locator, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { assertNoA11yViolations } from "./a11y";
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

test("vider la date de départ d'un intervalle laisse le serveur appliquer aujourd'hui", async ({
  page,
}) => {
  const dialog = await openNewTask(page);
  await dialog.getByLabel(fields.title).fill("Arroser le ficus");
  await dialog.getByRole("radio", { name: "Intervalle", exact: true }).click();
  await dialog.getByLabel(fields.startDate).fill("");

  await save(page, dialog);

  await expect(
    page.getByRole("button", { name: fr.today.complete("Arroser le ficus"), exact: true }),
  ).toBeVisible();
});

test("passer une routine à l'intervalle réinitialise la date de départ à aujourd'hui", async ({
  page,
}) => {
  await page.goto("/");
  const created = await page.evaluate(async () => {
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Nettoyer le four",
        emoji: "🧽",
        kind: "recurring",
        schedule: { kind: "weekdays", weekdays: [1] },
        startDate: "2026-11-01",
      }),
    });
    return { status: res.status, body: (await res.json()) as { task?: { id: string } } };
  });
  expect(created.status).toBe(201);
  const taskId = created.body.task?.id;
  if (taskId === undefined) throw new Error("Tâche créée sans identifiant.");

  await page.goto(`/?tache=${taskId}`);
  const dialog = page.getByRole("dialog", { name: fr.taskForm.editTitle });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("radio", { name: "Intervalle", exact: true }).click();

  await expect(dialog.getByLabel(fields.startDate)).toHaveValue("2026-11-24");
});

test("un lien vers une tâche absente affiche un état explicite, pas un squelette", async ({
  page,
}) => {
  await page.goto("/?tache=tache-inconnue");

  const dialog = page.getByRole("dialog", { name: fr.taskForm.editTitle });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(fr.taskForm.notFound)).toBeVisible();
});

test("une erreur de chargement du formulaire propose de réessayer", async ({ page }) => {
  await page.route("**/api/tasks", (route) => route.abort());
  await page.goto("/?tache=nouvelle");

  const dialog = page.getByRole("dialog", { name: fr.taskForm.createTitle });
  await expect(dialog.getByText(fr.taskForm.loadFailed)).toBeVisible({ timeout: 15_000 });

  await page.unroute("**/api/tasks");
  await dialog.getByRole("button", { name: fr.taskForm.retry }).click();
  await expect(dialog.getByLabel(fields.title)).toBeVisible();
});

test("un refus serveur ciblé affiche le message de son code, pas le message générique", async ({
  page,
}) => {
  await page.route("**/api/tasks", async (route) => {
    if (route.request().method() === "POST") {
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({ error: "invalid_owner" }),
      });
      return;
    }
    await route.continue();
  });

  const dialog = await openNewTask(page);
  await dialog.getByLabel(fields.title).fill("Ranger le garage");
  await dialog.getByRole("switch", { name: fields.maxDelayToggle }).click();
  await dialog.getByRole("button", { name: fr.taskForm.save }).click();

  await expect(dialog.getByText(fr.taskForm.errors.owner)).toBeVisible();
  await expect(dialog.getByText(fr.taskForm.errors.fail)).toHaveCount(0);
});

test("un envoi coupé par le réseau garde la sheet ouverte, le message générique lisible et le bouton actif", async ({
  page,
}) => {
  const dialog = await openNewTask(page);
  await page.route("**/api/tasks", (route) =>
    route.request().method() === "POST" ? route.abort("failed") : route.continue(),
  );
  await dialog.getByLabel(fields.title).fill("Ranger le garage");
  await dialog.getByRole("switch", { name: fields.maxDelayToggle }).click();
  await dialog.getByRole("button", { name: fr.taskForm.save }).click();

  await expect(dialog.getByText(fr.taskForm.errors.fail)).toBeVisible();
  await expect(dialog.getByText(fr.taskForm.errors.owner)).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: fr.taskForm.save })).toBeEnabled();
  await assertNoA11yViolations(page);

  await dialog.getByRole("button", { name: fr.common.cancel }).click();
  await expect(
    page.getByRole("button", { name: fr.today.complete("Ranger le garage"), exact: true }),
  ).toHaveCount(0);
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
