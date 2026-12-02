import { expect, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { demoBaseUrl, signedInTest as test } from "./session";

// Sous la garde de session : le navigateur est connecté comme Alex sur l'instance `demo`.
test.use({ baseURL: demoBaseUrl });

const t = fr.catalogue;

const sheet = (page: Page) => page.getByRole("dialog", { name: t.sheet.title });

async function openSheet(page: Page) {
  const trigger = page.getByRole("button", { name: t.sheet.openMedium });
  await trigger.click();
  await expect(sheet(page)).toBeVisible();
  return trigger;
}

test.beforeEach(async ({ page }) => {
  await page.goto("/_catalogue");
  await expect(page.getByRole("heading", { level: 1, name: t.title })).toBeVisible();
});

test.describe("Sheet", () => {
  test("s'ouvre puis se ferme par « Annuler », focus rendu au bouton d'ouverture", async ({
    page,
  }) => {
    const trigger = await openSheet(page);
    // Focus piégé : il reste dans la sheet.
    await expect(sheet(page).locator(":focus")).toHaveCount(1);
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
      await expect(sheet(page).locator(":focus")).toHaveCount(1);
    }

    await sheet(page).getByRole("button", { name: fr.common.cancel }).click();

    await expect(sheet(page)).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("« OK » ferme la sheet et confirme", async ({ page }) => {
    await openSheet(page);

    await sheet(page).getByRole("button", { name: t.sheet.confirm, exact: true }).click();

    await expect(sheet(page)).toBeHidden();
    await expect(page.getByRole("status", { name: fr.toast.region })).toContainText(t.sheet.saved);
  });

  test("se ferme par Échap", async ({ page }) => {
    const trigger = await openSheet(page);

    await page.keyboard.press("Escape");

    await expect(sheet(page)).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("se ferme par un tap sur le fond", async ({ page }) => {
    await openSheet(page);

    // Le fond assombri reste visible au-dessus de la sheet moyenne.
    await page.mouse.click(200, 40);

    await expect(sheet(page)).toBeHidden();
  });

  test("se ferme en la glissant vers le bas au-delà de 30 % de sa hauteur", async ({ page }) => {
    await openSheet(page);
    const box = await settledBox(page);

    // Petit glisser (10 %) lent : la sheet revient en place.
    await drag(page, box, 0.1);
    await expect(sheet(page)).toBeVisible();
    await expect.poll(async () => (await sheet(page).boundingBox())?.y).toBeCloseTo(box.y, 0);

    // Glisser de 50 % lent : elle se ferme.
    await drag(page, box, 0.5);
    await expect(sheet(page)).toBeHidden();
  });

  test("passe au grand cran vers le haut, puis se ferme dès 30 % vers le bas", async ({ page }) => {
    await openSheet(page);
    await expect(sheet(page)).toHaveAttribute("data-detent", "medium");
    const medium = await settledBox(page);

    await drag(page, medium, -0.3);
    await expect(sheet(page)).toHaveAttribute("data-detent", "large");
    // Grand cran posé : la hauteur a fini de croître.
    await expect.poll(async () => (await settledBox(page)).height).toBeGreaterThan(medium.height);
    const large = await settledBox(page);

    await drag(page, large, 0.4);

    await expect(sheet(page)).toBeHidden();
  });
});

/** Boîte de la sheet une fois l'entrée en ressort posée (même position sur deux images). */
async function settledBox(page: Page) {
  await expect(async () => {
    const before = await sheet(page).boundingBox();
    await page.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => r(true))));
    expect(await sheet(page).boundingBox()).toEqual(before);
  }).toPass();
  const box = await sheet(page).boundingBox();
  if (!box) throw new Error("sheet sans boîte");
  return box;
}

/** Glisse lentement la poignée d'une part `ratio` de la hauteur de la sheet (> 0 : vers le bas). */
async function drag(
  page: Page,
  box: { x: number; y: number; width: number; height: number },
  ratio: number,
) {
  const x = box.x + box.width / 2;
  const y = box.y + 10;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + box.height * ratio, { steps: 20 });
  await page.mouse.up();
}

test.describe("Toast", () => {
  test("« Annuler » déclenche l'action du toast puis le ferme", async ({ page }) => {
    const status = page.getByTestId("toast-task-status");
    await expect(status).toHaveText(t.toast.todo);

    await page.getByRole("button", { name: t.toast.validate }).click();
    await expect(status).toHaveText(t.toast.done);
    const toaster = page.getByRole("status", { name: fr.toast.region });
    await expect(toaster).toHaveAttribute("aria-live", "polite");
    await expect(toaster).toContainText(t.toast.validated);

    await toaster.getByRole("button", { name: fr.common.undo }).click();

    await expect(status).toHaveText(t.toast.todo);
    await expect(toaster.locator('[data-slot="toast"]')).toHaveCount(0);
  });

  test("un nouveau toast remplace le précédent", async ({ page }) => {
    const toaster = page.getByRole("status", { name: fr.toast.region });
    await page.getByRole("button", { name: t.toast.validate }).click();
    await expect(toaster).toContainText(t.toast.validated);

    await page.getByRole("button", { name: t.toast.plain }).click();

    await expect(toaster.locator('[data-slot="toast"]')).toHaveCount(1);
    await expect(toaster).toContainText(t.toast.plainMessage);
    await expect(toaster).not.toContainText(t.toast.validated);
  });
});

test("le SegmentedControl se pilote aux flèches du clavier", async ({ page }) => {
  const group = page.getByRole("radiogroup", { name: t.segmented.viewLabel });
  const [month, week, day] = t.segmented.view.map((o) =>
    group.getByRole("radio", { name: o.label }),
  );
  if (!month || !week || !day) throw new Error("segments manquants");
  await expect(week).toBeChecked();

  await week.focus();
  await page.keyboard.press("ArrowRight");
  await expect(day).toBeChecked();
  await expect(day).toBeFocused();
  await expect(week).not.toBeChecked();

  // Bouclage : après le dernier, le premier.
  await page.keyboard.press("ArrowRight");
  await expect(month).toBeChecked();
  await expect(month).toBeFocused();

  await page.keyboard.press("ArrowLeft");
  await expect(day).toBeChecked();

  // Un seul arrêt de tabulation : le segment choisi.
  await expect(day).toHaveAttribute("tabindex", "0");
  await expect(month).toHaveAttribute("tabindex", "-1");
});

test("la recherche de fuseau filtre la liste et « OK » applique le choix", async ({ page }) => {
  const value = page.getByTestId("time-zone-value");
  // Fuseau de l'appareil (Europe/Paris, cf. playwright.config.ts) proposé par défaut.
  await expect(value).toHaveText("Europe/Paris");

  await page.getByRole("button", { name: new RegExp(fr.timeZone.label) }).click();
  const picker = page.getByRole("dialog", { name: fr.timeZone.sheetTitle });
  const list = picker.getByRole("radiogroup", { name: fr.timeZone.listLabel });
  const all = await list.getByRole("radio").count();
  expect(all).toBeGreaterThan(300);

  await picker.getByRole("searchbox", { name: fr.timeZone.search }).fill("São");

  const saoPaulo = list.getByRole("radio", { name: "Sao Paulo, America" });
  await expect(saoPaulo).toBeVisible();
  const filtered = await list.getByRole("radio").count();
  expect(filtered).toBeLessThan(5);
  await expect(list.getByRole("radio", { name: /Paris/ })).toHaveCount(0);

  await saoPaulo.check({ force: true });
  await picker.getByRole("button", { name: fr.common.ok, exact: true }).click();

  await expect(picker).toBeHidden();
  await expect(value).toHaveText("America/Sao_Paulo");

  await page.getByRole("button", { name: new RegExp(fr.timeZone.label) }).click();
  await picker.getByRole("searchbox", { name: fr.timeZone.search }).fill("atlantide");
  await expect(picker).toContainText(fr.timeZone.noResult("atlantide"));
});

test("le dialogue de confirmation porte un libellé explicite et « Annuler »", async ({ page }) => {
  await page.getByRole("button", { name: t.confirm.open }).click();
  const dialog = page.getByRole("alertdialog", { name: t.confirm.title });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: fr.common.cancel })).toBeFocused();

  await dialog.getByRole("button", { name: fr.common.cancel }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: t.confirm.open }).click();
  await dialog.getByRole("button", { name: t.confirm.action }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status", { name: fr.toast.region })).toContainText(t.confirm.done);
});

test("le sélecteur d'emoji s'ouvre sans déborder la carte du catalogue", async ({ page }) => {
  await page.getByRole("button", { name: fr.emoji.choose("🧺") }).click();
  const grid = page.getByRole("group", { name: fr.emoji.gridLabel });
  await expect(grid).toBeVisible();

  const box = await grid.boundingBox();
  if (!box) throw new Error("grille d'emoji sans boîte");
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(393);
});
