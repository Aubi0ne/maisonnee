import { expect, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { demoBaseUrl, signedInTest as test } from "./session";

// Alex, connecté sur l'instance `demo` (horloge figée au mardi 24 novembre 18:30, Europe/Paris).
// Les autres parcours partagent cette instance : ces tests ne modifient que des tâches qu'ils
// n'observent pas (celles de Sam, hors de la vue « Moi » d'Aujourd'hui).
test.use({ baseURL: demoBaseUrl });

const sheet = (page: Page) => page.getByRole("dialog", { name: fr.taskSheet.title });
const open = (page: Page, title: string) =>
  page.getByRole("button", { name: fr.taskList.open(title) });
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const toast = (page: Page) => page.getByRole("status", { name: fr.toast.region });

async function openFinished(page: Page) {
  const toggle = page.getByRole("button", { name: fr.taskList.finished });
  // Après un rechargement, le toggle n'existe qu'une fois les tâches chargées : sur un runner lent,
  // l'assertion d'attribut partait avant le rendu et échouait en 5 s (flake de #33).
  await expect(toggle).toBeVisible({ timeout: 10_000 });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

test("la recherche par titre ignore la casse et les accents", async ({ page }) => {
  await page.goto("/taches");
  await expect(page.getByRole("heading", { level: 1, name: fr.tasks.title })).toBeVisible();
  const search = page.getByLabel(fr.taskList.searchLabel);

  await search.fill("VELO");
  await expect(open(page, "Réparer le vélo")).toBeVisible();
  await expect(open(page, "Poubelle jaune")).toHaveCount(0);

  await search.fill("rien de tel");
  await expect(page.getByText(fr.taskList.noResult.title)).toBeVisible();

  await search.fill("");
  await expect(open(page, "Poubelle jaune")).toBeVisible();
});

test("les tâches se regroupent par owner (défaut) ou par statut", async ({ page }) => {
  await page.goto("/taches");
  await expect(region(page, "Alex").getByText("Poubelle jaune")).toBeVisible();
  await expect(region(page, "Sam").getByText("Réparer le vélo")).toBeVisible();

  await page.getByRole("radio", { name: "Par statut" }).click();
  await expect(region(page, fr.taskList.status.late).getByText("Poubelle jaune")).toBeVisible();
  await expect(region(page, fr.taskList.status.todo).getByText("Promenade du chien")).toBeVisible();
  await expect(region(page, fr.taskList.status.upToDate)).toBeVisible();
  await expect(region(page, "Alex")).toHaveCount(0);
});

test("« Terminées » est repliée et liste les ponctuelles validées", async ({ page }) => {
  await page.goto("/taches");
  await expect(open(page, "Récupérer le colis")).toBeHidden();

  await openFinished(page);
  await expect(open(page, "Récupérer le colis")).toBeVisible();
  await expect(open(page, "Vaisselle du midi")).toBeVisible();
});

test("un tap sur le corps d'une ligne d'Aujourd'hui ouvre la fiche sans valider", async ({
  page,
}) => {
  await page.goto("/");
  await open(page, "Poubelle jaune").click();

  const fiche = sheet(page);
  await expect(fiche.getByRole("heading", { name: "Poubelle jaune" })).toBeVisible();
  await expect(fiche.getByText("Jeu.", { exact: true })).toBeVisible();
  await expect(fiche.getByRole("button", { name: fr.taskSheet.complete })).toBeVisible();

  await fiche.getByRole("button", { name: fr.taskSheet.close }).click();
  await expect(fiche).toBeHidden();
  await expect(
    page.getByRole("button", { name: fr.today.complete("Poubelle jaune") }),
  ).toBeVisible();
});

test("la fiche ouverte depuis Tâches montre notes et activité, et « Modifier » ouvre le formulaire pré-rempli", async ({
  page,
}) => {
  await page.goto("/taches");
  await open(page, "Lancer le Roomba").click();

  const fiche = sheet(page);
  await expect(fiche.getByText("3 jours")).toBeVisible();
  await expect(
    fiche
      .getByRole("region", { name: fr.taskSheet.notes })
      .getByText("Ramasser les câbles du salon avant de le lancer."),
  ).toBeVisible();
  const activity = fiche.getByRole("region", { name: fr.taskSheet.activity });
  // Validation seedée du samedi (d'autres parcours valident et annulent Roomba aujourd'hui).
  await expect(activity.getByText("Sam. 21 nov. 09:00")).toBeVisible();
  await expect(activity.getByText(fr.taskSheet.validatedBy("Alex")).last()).toBeVisible();

  await fiche.getByRole("button", { name: fr.taskSheet.edit }).click();
  await expect(fiche).toBeHidden();
  await expect(page).toHaveURL(/[?&]tache=[0-9a-f-]+/);
  await expect(page).not.toHaveURL(/fiche=/);

  const form = page.getByRole("dialog", { name: fr.taskForm.editTitle });
  await expect(form).toBeVisible();
  await expect(form.getByLabel(fr.taskForm.fields.title)).toHaveValue("Lancer le Roomba");
  await expect(form.getByLabel(fr.taskForm.fields.notes)).toHaveValue(
    "Ramasser les câbles du salon avant de le lancer.",
  );

  // Fermer le formulaire sans enregistrer revient à l'onglet, sans fiche ni formulaire.
  await form.getByRole("button", { name: fr.common.cancel }).click();
  await expect(form).toBeHidden();
  await expect(fiche).toBeHidden();
  await expect(page).toHaveURL(/\/taches$/);
});

test("la fiche d'une routine séquentielle montre l'étape en cours et son retard à l'instant de la réponse", async ({
  page,
}) => {
  await page.goto("/taches");

  // La ligne de l'onglet Tâches et la fiche partagent l'instant de `GET /api/tasks` (18:30), pas midi.
  await expect(page.getByText("« Étendre » · en retard depuis 2 h ⏰")).toBeVisible();
  await open(page, "Lessive").click();

  const fiche = sheet(page);
  const steps = fiche.getByRole("region", { name: `${fr.taskSheet.steps} · 1 / 3` });
  await expect(steps).toBeVisible();
  await expect(steps.getByText("en retard depuis 2 h ⏰")).toBeVisible();
});

test("le + de l'onglet Tâches ouvre le formulaire de création", async ({ page }) => {
  await page.goto("/taches");
  await page.getByRole("button", { name: fr.tasks.newTask }).click();
  const form = page.getByRole("dialog", { name: fr.taskForm.createTitle });
  await expect(form).toBeVisible();
  await expect(form.getByLabel(fr.taskForm.fields.title)).toHaveValue("");
  await form.getByRole("button", { name: fr.common.cancel }).click();
  await expect(form).toBeHidden();
  await expect(page).toHaveURL(/\/taches$/);
});

test("une validation du jour s'annule depuis l'activité de la fiche", async ({ page }) => {
  await page.goto("/taches");
  await open(page, "Réparer le vélo").click();
  const fiche = sheet(page);
  const activity = fiche.getByRole("region", { name: fr.taskSheet.activity });
  await expect(activity.getByText(fr.taskSheet.activityEmpty)).toBeVisible();

  await fiche.getByRole("button", { name: fr.taskSheet.complete }).click();
  const entry = activity.getByText(`${fr.taskSheet.validatedBy("Alex")} · ${fr.taskSheet.help}`);
  await expect(entry).toBeVisible();
  await expect(fiche.getByRole("button", { name: fr.taskSheet.cancelToday })).toBeVisible();

  await activity
    .getByRole("button", { name: fr.taskSheet.cancelEntryLabel("Aujourd’hui 18:30") })
    .click();
  await expect(entry).toHaveAttribute("data-cancelled", "true");
  await expect(entry).toHaveCSS("text-decoration-line", "line-through");
  await expect(fiche.getByRole("button", { name: fr.taskSheet.complete })).toBeVisible();
  await expect(activity.getByRole("button", { name: /^Annuler la validation de/ })).toHaveCount(0);
});

test("supprimer une tâche puis « Annuler » la restaure avec son activité, puis la suppression confirmée la retire", async ({
  page,
}) => {
  await page.goto("/taches");
  await openFinished(page);
  await open(page, "Récupérer le colis").click();
  const fiche = sheet(page);

  await fiche.getByRole("button", { name: fr.taskSheet.delete }).click();
  await page.getByRole("button", { name: fr.taskSheet.deleteConfirm }).click();
  await expect(fiche).toBeHidden();
  await expect(toast(page).getByText(fr.taskSheet.deleted)).toBeVisible();
  await expect(open(page, "Récupérer le colis")).toHaveCount(0);

  await toast(page).getByRole("button", { name: fr.common.undo }).click();
  await expect(open(page, "Récupérer le colis")).toBeVisible();
  await open(page, "Récupérer le colis").click();
  await expect(
    fiche
      .getByRole("region", { name: fr.taskSheet.activity })
      .getByText(fr.taskSheet.validatedBy("Sam")),
  ).toBeVisible();

  await fiche.getByRole("button", { name: fr.taskSheet.delete }).click();
  await page.getByRole("button", { name: fr.taskSheet.deleteConfirm }).click();
  await expect(toast(page).getByText(fr.taskSheet.deleted)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: fr.tasks.title })).toBeVisible();
  await openFinished(page);
  await expect(open(page, "Vaisselle du midi")).toBeVisible();
  await expect(open(page, "Récupérer le colis")).toHaveCount(0);
});
