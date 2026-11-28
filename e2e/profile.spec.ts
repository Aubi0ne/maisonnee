import { expect, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { demoBaseUrl, signedInTest as test } from "./session";

// Alex, connecté sur l'instance `demo`, avec une passkey de démonstration (« Mac · Safari »).
test.use({ baseURL: demoBaseUrl });

const sheet = (page: Page) => page.getByRole("dialog", { name: fr.profile.title });
const openProfile = (page: Page) => page.getByRole("button", { name: fr.profile.open }).click();
const passkeyRows = (page: Page) =>
  sheet(page).getByRole("region", { name: fr.profile.passkeys.title }).getByRole("listitem");

/** Authentificateur virtuel CDP : ctap2, interne, clé résidente, `userVerification` requise. */
async function addVirtualAuthenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page);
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
}

test("l'avatar ouvre le profil par ?profil et « retour » le ferme", async ({ page }) => {
  await page.goto("/");

  await openProfile(page);
  await expect(sheet(page)).toBeVisible();
  await expect(page).toHaveURL((url) => url.searchParams.has("profil"));

  await page.goBack();
  await expect(sheet(page)).toBeHidden();
  await expect(page).toHaveURL((url) => !url.searchParams.has("profil"));
});

test("un lien ?profil ouvre le profil, qui se ferme par « Fermer »", async ({ page }) => {
  await page.goto("/foyer?profil");

  await expect(sheet(page)).toBeVisible();
  await sheet(page).getByRole("button", { name: fr.profile.close }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(page).toHaveURL((url) => !url.searchParams.has("profil"));
});

test("ajouter une seconde passkey, supprimer la première, puis la dernière ne peut plus l'être", async ({
  page,
}) => {
  await addVirtualAuthenticator(page);
  await page.goto("/");
  await openProfile(page);
  await expect(passkeyRows(page)).toHaveCount(1);
  // Une seule passkey : pas de bouton de suppression.
  await expect(sheet(page).getByRole("button", { name: /^Supprimer la passkey de / })).toHaveCount(
    0,
  );

  await sheet(page).getByRole("button", { name: fr.profile.passkeys.add }).click();
  await expect(passkeyRows(page)).toHaveCount(2);

  // Supprimer la première (celle de démonstration), après confirmation.
  await sheet(page)
    .getByRole("button", { name: fr.profile.passkeys.remove("Mac · Safari") })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: fr.profile.passkeys.confirm.action })
    .click();
  await expect(passkeyRows(page)).toHaveCount(1);
  await expect(passkeyRows(page).getByText("Mac · Safari")).toBeHidden();

  // La dernière ne se supprime plus : le bouton a disparu.
  await expect(sheet(page).getByRole("button", { name: /^Supprimer la passkey de / })).toHaveCount(
    0,
  );
});

test("changer de thème l'applique, l'enregistre sur le membre et persiste au rechargement", async ({
  page,
}) => {
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).not.toHaveAttribute("data-theme", /.+/);

  await openProfile(page);
  await sheet(page).getByRole("radio", { name: "Sombre" }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");

  // Enregistré côté serveur, sur le membre.
  await expect
    .poll(async () => ((await (await page.request.get("/api/me")).json()) as MeBody).member.theme)
    .toBe("dark");

  // Le rechargement garde `?profil` : la sheet est toujours ouverte, le thème aussi.
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(sheet(page)).toBeVisible();

  // Retour au thème de l'appareil pour ne pas laisser la démo en sombre.
  await sheet(page).getByRole("radio", { name: "Auto" }).click();
  await expect(html).not.toHaveAttribute("data-theme", /.+/);
  await expect
    .poll(async () => ((await (await page.request.get("/api/me")).json()) as MeBody).member.theme)
    .toBe("auto");
});

type MeBody = { member: { theme: string } };
