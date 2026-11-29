import { expect, type Browser, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { demoBaseUrl, signedInTest as test } from "./session";

// Instance `demo` : Alex (admin, connecté) a déjà Sam et l'invitation « Pour Camille ».
test.use({ baseURL: demoBaseUrl });

/** Un second navigateur, avec son authentificateur virtuel (ctap2, interne, clé résidente, UV). */
async function newVisitor(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({ baseURL: baseURL ?? "" });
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

/** Crée une invitation depuis le Foyer d'Alex et rend son lien (la sheet reste ouverte). */
async function createLink(page: Page, label: string): Promise<string> {
  await page.getByRole("button", { name: fr.household.invite }).click();
  const sheet = page.getByRole("dialog", { name: fr.invitation.sheetTitle });
  await sheet.getByLabel(fr.invitation.label).fill(label);
  await sheet.getByRole("button", { name: fr.invitation.create }).click();
  return sheet.getByLabel(fr.invitation.linkLabel).inputValue();
}

test("Alex invite, la personne rejoint avec sa passkey, puis une révocation rend un lien inutilisable", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: baseURL ?? "",
  });
  await page.goto("/foyer");
  await expect(page.getByText("Camille", { exact: true })).toBeVisible();

  // Alex crée le lien : `ORIGIN/rejoindre#<jeton>`, copié et annoncé par un toast.
  const link = await createLink(page, "Louise");
  expect(link).toMatch(new RegExp(`^${baseURL}/rejoindre#.{43}$`));
  await page.getByRole("button", { name: fr.invitation.share }).click();
  await expect(page.getByRole("status", { name: fr.toast.region })).toContainText(
    fr.invitation.copied,
  );
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  await expect(page.getByRole("dialog", { name: fr.invitation.sheetTitle })).toBeHidden();

  // Louise ouvre le lien sur son appareil : foyer et personne qui invite, nom pré-rempli.
  const louise = await newVisitor(browser, baseURL);
  await louise.goto(link);
  await expect(louise.getByRole("heading", { level: 1, name: fr.join.title })).toBeVisible();
  await expect(louise.getByText(fr.join.intro("Alex", "La maison des Martin"))).toBeVisible();
  await expect(louise.getByLabel(fr.join.name.label)).toHaveValue("Louise");

  // Un nom déjà pris est refusé dans le champ ; puis elle choisit un emoji et crée sa passkey.
  await louise.getByLabel(fr.join.name.label).fill("alex");
  await louise.getByRole("button", { name: fr.join.submit }).click();
  await expect(louise.getByText(fr.join.errors.nameTaken)).toBeVisible();
  await louise.getByLabel(fr.join.name.label).fill("Louise");
  await louise.getByRole("radio", { name: fr.join.avatar.emoji }).click();
  await louise.getByRole("radio", { name: "🦁" }).click();
  await louise.getByRole("button", { name: fr.join.submit }).click();
  await expect(louise).toHaveURL((url) => url.pathname === "/");
  await expect(louise.getByRole("img", { name: "Louise" })).toBeVisible();

  // Le même lien ne sert plus, et un appareil connecté voit qu'il fait déjà partie du foyer.
  await louise.goto(link);
  await expect(
    louise.getByRole("heading", { level: 1, name: fr.join.alreadyMember.title }),
  ).toBeVisible();
  await expect(louise.getByRole("link", { name: fr.join.alreadyMember.openApp })).toBeVisible();

  // Louise est membre, pas admin : elle voit les invitations en attente, sans pouvoir inviter ni révoquer.
  await louise.goto("/foyer");
  await expect(louise.getByText("Camille", { exact: true })).toBeVisible();
  await expect(louise.getByRole("button", { name: fr.household.invite })).toBeHidden();
  await expect(louise.getByRole("button", { name: new RegExp(fr.household.revoke) })).toBeHidden();

  // Louise apparaît dans le Foyer d'Alex, et son invitation n'est plus en attente.
  await page.reload();
  await expect(page.getByText("Louise", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: `${fr.household.revoke} Louise` })).toBeHidden();

  // Une autre invitation, révoquée : son lien reste inutilisable.
  const revokedLink = await createLink(page, "Éphémère");
  await page
    .getByRole("dialog", { name: fr.invitation.sheetTitle })
    .getByRole("button", { name: fr.common.cancel })
    .click();
  await page.getByRole("button", { name: `${fr.household.revoke} Éphémère` }).click();
  await page.getByRole("button", { name: fr.household.revokeConfirm }).click();
  await expect(page.getByText("Éphémère", { exact: true })).toBeHidden();

  const stranger = await newVisitor(browser, baseURL);
  await stranger.goto(revokedLink);
  await expect(stranger.getByRole("alert")).toHaveText(fr.join.invalid.invitation_revoked);
  await expect(stranger.getByLabel(fr.join.name.label)).toBeHidden();
});
