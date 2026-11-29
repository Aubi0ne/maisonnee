// Un second appareil (navigateur à part, avec son authentificateur virtuel) et le parcours qui y
// fait entrer un nouveau membre, pour les specs qui agissent sur d'autres membres que ceux du seed.
import { expect, type Browser, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";

/** Un navigateur neuf : authentificateur ctap2 interne, clé résidente, `userVerification` acceptée. */
export async function newVisitor(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({ baseURL: baseURL ?? "", timezoneId: "Europe/Paris" });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return page;
}

/** Depuis le Foyer d'un admin, crée une invitation « Pour <label> » et rend son lien. */
async function createInvitationLink(admin: Page, label: string): Promise<string> {
  await admin.goto("/foyer");
  await admin.getByRole("button", { name: fr.household.invite }).click();
  const sheet = admin.getByRole("dialog", { name: fr.invitation.sheetTitle });
  await sheet.getByLabel(fr.invitation.label).fill(label);
  await sheet.getByRole("button", { name: fr.invitation.create }).click();
  const link = await sheet.getByLabel(fr.invitation.linkLabel).inputValue();
  await sheet.getByRole("button", { name: fr.common.cancel }).click();
  await expect(sheet).toBeHidden();
  return link;
}

/** Un nouveau membre « <name> » rejoint le foyer sur son propre appareil, invité par `admin`. */
export async function joinAsNewMember(
  admin: Page,
  browser: Browser,
  baseURL: string | undefined,
  name: string,
): Promise<Page> {
  const link = await createInvitationLink(admin, name);
  const device = await newVisitor(browser, baseURL);
  await device.goto(link);
  await device.getByRole("button", { name: fr.join.submit }).click();
  await expect(device).toHaveURL((url) => url.pathname === "/");
  await expect(device.getByRole("img", { name })).toBeVisible();
  return device;
}
