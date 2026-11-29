import { expect, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { demoBaseUrl, signedInTest as test } from "./session";
import { joinAsNewMember, newVisitor } from "./visitor";

// Instance `demo` : Alex (admin, connecté) et Sam (membre) ; les membres créés ici sont retirés ou
// restent sans effet sur les autres specs.
test.use({ baseURL: demoBaseUrl });

const memberSheet = (page: Page) => page.getByRole("dialog", { name: fr.member.sheetTitle });
const openMember = async (page: Page, name: string) => {
  await page.goto("/foyer");
  await page.getByRole("button", { name: fr.household.openMember(name) }).click();
  await expect(memberSheet(page)).toBeVisible();
};

test("la fiche d'un membre est adressable et montre ses actions selon les règles", async ({
  page,
}) => {
  await openMember(page, "Sam");

  // Adressable : `?membre=<id>` ouvre la fiche, même après rechargement.
  await expect(page).toHaveURL((url) => url.searchParams.has("membre"));
  await page.reload();
  const sam = memberSheet(page);
  await expect(sam).toBeVisible();
  await expect(sam.getByRole("heading", { name: "Sam" })).toBeVisible();
  await expect(sam.getByText(fr.household.role.member, { exact: true })).toBeVisible();
  await expect(sam.getByText(/^Dans le foyer depuis le \d{1,2}(er)? \S+ \d{4}$/)).toBeVisible();
  // Les actions non permises sont masquées, pas grisées.
  await expect(sam.getByRole("button", { name: fr.member.promote })).toBeVisible();
  await expect(sam.getByRole("button", { name: fr.member.demote })).toHaveCount(0);

  // « Retour » ferme la fiche.
  await page.goBack();
  await expect(memberSheet(page)).toBeHidden();

  // Sa propre fiche : dernier admin, ni retrait, ni lien de récupération, ni rétrogradation.
  await page.getByRole("button", { name: fr.household.openMember("Alex") }).click();
  const alex = memberSheet(page);
  await expect(alex.getByText(fr.member.lastAdmin)).toBeVisible();
  await expect(alex.getByRole("button")).toHaveCount(1); // « Fermer » seul
});

test("promouvoir Sam admin, puis le rétrograder", async ({ page }) => {
  await openMember(page, "Sam");
  const sheet = memberSheet(page);

  await sheet.getByRole("button", { name: fr.member.promote }).click();
  await expect(sheet.getByText(fr.household.role.admin, { exact: true })).toBeVisible();
  await expect(sheet.getByRole("button", { name: fr.member.promote })).toHaveCount(0);

  await sheet.getByRole("button", { name: fr.member.demote }).click();
  await expect(sheet.getByText(fr.household.role.member, { exact: true })).toBeVisible();
  await expect(sheet.getByRole("button", { name: fr.member.promote })).toBeVisible();
});

test("retirer un membre le déconnecte et le renvoie vers /bienvenue", async ({
  page,
  browser,
  baseURL,
}) => {
  const jordan = await joinAsNewMember(page, browser, baseURL, "Jordan");

  await openMember(page, "Jordan");
  await memberSheet(page)
    .getByRole("button", { name: fr.member.remove("Jordan") })
    .click();
  await page
    .getByRole("alertdialog", { name: fr.member.removeTitle("Jordan") })
    .getByRole("button", { name: fr.member.remove("Jordan") })
    .click();
  await expect(memberSheet(page)).toBeHidden();
  await expect(page.getByText("Jordan", { exact: true })).toBeHidden();

  // Sa requête suivante reçoit 401 : l'app le renvoie vers /bienvenue.
  await jordan.getByRole("link", { name: fr.tabs.household }).click();
  await expect(jordan).toHaveURL((url) => url.pathname === "/bienvenue");
});

test("récupérer l'accès d'un membre avec un lien, une seule fois", async ({
  page,
  browser,
  baseURL,
}) => {
  await joinAsNewMember(page, browser, baseURL, "Maëlle");

  // Alex génère le lien depuis la fiche : `ORIGIN/recuperation#<jeton>`, affiché une fois.
  await openMember(page, "Maëlle");
  const sheet = memberSheet(page);
  await expect(sheet.getByRole("button", { name: fr.member.remove("Maëlle") })).toBeVisible();
  await sheet.getByRole("button", { name: fr.recoveryLink.create }).click();
  const link = await sheet.getByLabel(fr.recoveryLink.label).inputValue();
  expect(link).toMatch(new RegExp(`^${baseURL}/recuperation#.{43}$`));

  // Maëlle a perdu ses appareils : un appareil neuf ouvre le lien et crée sa passkey.
  const newDevice = await newVisitor(browser, baseURL);
  await newDevice.goto(link);
  await expect(
    newDevice.getByRole("heading", { level: 1, name: fr.recovery.hello("Maëlle") }),
  ).toBeVisible();
  await newDevice.getByRole("button", { name: fr.recovery.submit }).click();
  await expect(newDevice).toHaveURL((url) => url.pathname === "/");
  await expect(newDevice.getByRole("img", { name: "Maëlle" })).toBeVisible();

  // Le lien est consommé ; un appareil déjà connecté demande de se déconnecter d'abord.
  await newDevice.goto(link);
  await expect(
    newDevice.getByRole("heading", { level: 1, name: fr.recovery.signOutFirst.title }),
  ).toBeVisible();
  const stranger = await newVisitor(browser, baseURL);
  await stranger.goto(link);
  await expect(stranger.getByRole("alert")).toHaveText(fr.recovery.invalid.recovery_used);

  // Maëlle quitte la démo : on la retire pour libérer sa place.
  await openMember(page, "Maëlle");
  await memberSheet(page)
    .getByRole("button", { name: fr.member.remove("Maëlle") })
    .click();
  await page
    .getByRole("alertdialog", { name: fr.member.removeTitle("Maëlle") })
    .getByRole("button", { name: fr.member.remove("Maëlle") })
    .click();
  await expect(memberSheet(page)).toBeHidden();
});

test("un membre retiré qui change d'onglet est renvoyé vers /bienvenue", async ({
  page,
  browser,
  baseURL,
}) => {
  const kim = await joinAsNewMember(page, browser, baseURL, "Kim");

  await openMember(page, "Kim");
  await memberSheet(page)
    .getByRole("button", { name: fr.member.remove("Kim") })
    .click();
  await page
    .getByRole("alertdialog", { name: fr.member.removeTitle("Kim") })
    .getByRole("button", { name: fr.member.remove("Kim") })
    .click();
  await expect(memberSheet(page)).toBeHidden();

  // Aucune requête de données sur cet onglet : seul `GET /api/me` (l'avatar) part, et reçoit 401.
  await kim.getByRole("link", { name: fr.tabs.tasks }).click();
  await expect(kim).toHaveURL((url) => url.pathname === "/bienvenue");
});
