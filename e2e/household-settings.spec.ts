import { expect, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { demoBaseUrl, signedInTest as test } from "./session";
import { joinAsNewMember } from "./visitor";

// Alex (admin, connecté) sur l'instance `demo` : il règle le foyer, puis un membre invité le lit.
test.use({ baseURL: demoBaseUrl });

const { settings } = fr.household;

const settingsSheet = (page: Page) => page.getByRole("dialog", { name: settings.sheetTitle });

const openSettings = async (page: Page) => {
  await page.goto("/foyer");
  await page.getByRole("button", { name: settings.open }).click();
  await expect(settingsSheet(page)).toBeVisible();
};

const step = (page: Page, direction: "decrease" | "increase", label: string) =>
  settingsSheet(page).getByRole("button", { name: fr.stepper[direction](label) });

type MeBody = {
  household: {
    quietHours: { startHour: number; endHour: number };
    validationRule: string;
  };
};

const householdOf = async (page: Page) =>
  ((await (await page.request.get("/api/me")).json()) as MeBody).household;

test("un admin règle les heures calmes et qui valide, un membre les lit sans les changer", async ({
  page,
  browser,
  baseURL,
}) => {
  await openSettings(page);
  await expect(settingsSheet(page).getByText("21 h", { exact: true })).toBeVisible();
  await expect(settingsSheet(page).getByText("8 h", { exact: true })).toBeVisible();

  // 22 h – 7 h, et seuls les admins valident.
  await step(page, "increase", settings.quietHours.start).click();
  await step(page, "decrease", settings.quietHours.end).click();
  await settingsSheet(page)
    .getByRole("radio", { name: new RegExp(settings.validation.rules.admins.label) })
    .click();
  await settingsSheet(page).getByRole("button", { name: settings.save }).click();
  await expect(settingsSheet(page)).toBeHidden();

  await expect
    .poll(async () => householdOf(page))
    .toMatchObject({
      quietHours: { startHour: 22, endHour: 7 },
      validationRule: "admins",
    });

  // Un membre invité ouvre les mêmes réglages en lecture seule.
  const member = await joinAsNewMember(page, browser, baseURL, "Nina");
  await openSettings(member);
  await expect(settingsSheet(member).getByText(settings.readOnly)).toBeVisible();
  await expect(settingsSheet(member).getByText("22 h – 7 h", { exact: true })).toBeVisible();
  await expect(
    settingsSheet(member).getByText(settings.validation.rules.admins.label, { exact: true }),
  ).toBeVisible();
  await expect(settingsSheet(member).getByRole("button", { name: settings.save })).toHaveCount(0);

  // Alex remet les valeurs par défaut et retire Nina de la démo.
  await openSettings(page);
  await step(page, "decrease", settings.quietHours.start).click();
  await step(page, "increase", settings.quietHours.end).click();
  await settingsSheet(page)
    .getByRole("radio", { name: new RegExp(settings.validation.rules.any_other_member.label) })
    .click();
  await settingsSheet(page).getByRole("button", { name: settings.save }).click();
  await expect(settingsSheet(page)).toBeHidden();
  await expect
    .poll(async () => householdOf(page))
    .toMatchObject({
      quietHours: { startHour: 21, endHour: 8 },
      validationRule: "any_other_member",
    });

  await page.reload();
  await page.getByRole("button", { name: fr.household.openMember("Nina") }).click();
  const sheet = page.getByRole("dialog", { name: fr.member.sheetTitle });
  await sheet.getByRole("button", { name: fr.member.remove("Nina") }).click();
  await page
    .getByRole("alertdialog", { name: fr.member.removeTitle("Nina") })
    .getByRole("button", { name: fr.member.remove("Nina") })
    .click();
  await expect(sheet).toBeHidden();
});

test("un échec d'enregistrement garde la saisie et propose de réessayer", async ({ page }) => {
  await openSettings(page);
  await step(page, "increase", settings.quietHours.start).click();

  // Le réseau tombe : la sheet reste ouverte, la valeur saisie est là, « Réessayer » est proposé.
  await page.route("**/api/household/settings", (route) => route.abort());
  await settingsSheet(page).getByRole("button", { name: settings.save }).click();

  const sheet = settingsSheet(page);
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("alert")).toHaveText(settings.failed);
  await expect(sheet.getByRole("button", { name: settings.retry })).toBeVisible();
  await expect(sheet.getByText("22 h", { exact: true })).toBeVisible();

  // Le réseau revient : « Réessayer » enregistre la même saisie.
  await page.unroute("**/api/household/settings");
  await sheet.getByRole("button", { name: settings.retry }).click();
  await expect(sheet).toBeHidden();
  await expect
    .poll(async () => householdOf(page))
    .toMatchObject({ quietHours: { startHour: 22, endHour: 8 } });

  // Remet la valeur par défaut pour les autres parcours.
  await openSettings(page);
  await step(page, "decrease", settings.quietHours.start).click();
  await settingsSheet(page).getByRole("button", { name: settings.save }).click();
  await expect(settingsSheet(page)).toBeHidden();
  await expect
    .poll(async () => householdOf(page))
    .toMatchObject({ quietHours: { startHour: 21, endHour: 8 } });
});

test("les réglages sont adressables par ?reglages et « Fermer » les referme", async ({ page }) => {
  await page.goto("/foyer?reglages");

  await expect(settingsSheet(page)).toBeVisible();
  await settingsSheet(page).getByRole("button", { name: fr.profile.close }).click();
  await expect(settingsSheet(page)).toBeHidden();
  await expect(page).toHaveURL((url) => !url.searchParams.has("reglages"));
});
