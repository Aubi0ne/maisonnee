import { expect, test, type Page } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";

async function logOut(page: Page) {
  await page.getByRole("button", { name: fr.profile.open }).click();
  await page.getByRole("button", { name: fr.profile.logout }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/bienvenue");
}

// Instance vide (BASE_URL) : un seul foyer peut y être créé, ce parcours le crée puis vérifie qu'il
// n'y en aura pas un second. Authentificateur virtuel CDP : ctap2, interne, clé résidente, UV.
test("créer son foyer, se déconnecter, se reconnecter par passkey, puis une seconde création est refusée", async ({
  page,
  baseURL,
}) => {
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
  const heading = (name: string) => page.getByRole("heading", { level: 1, name });

  // Sans session, l'app renvoie sur /bienvenue ; l'instance est vide.
  await page.goto("/");
  await expect(page).toHaveURL((url) => url.pathname === "/bienvenue");
  await expect(heading(fr.welcome.title)).toBeVisible();
  await expect(page.getByText(fr.welcome.joinHint)).toBeHidden();
  await page.getByRole("link", { name: fr.welcome.createHousehold }).click();

  // Création du foyer et de la passkey.
  await expect(heading(fr.createHousehold.title)).toBeVisible();
  await page.getByLabel(fr.createHousehold.householdName.label).fill("La maison des Martin");
  await page.getByLabel(fr.createHousehold.memberName.label).fill("Alex");

  // Panne réseau : message calme, bouton réactivé, puis nouvel essai réussi.
  await page.route("**/api/household/register/options", (route) => route.abort());
  await page.getByRole("button", { name: fr.createHousehold.submit }).click();
  await expect(page.getByRole("alert")).toHaveText(fr.createHousehold.errors.failed);
  await expect(page.getByRole("button", { name: fr.createHousehold.submit })).toBeEnabled();
  await page.unroute("**/api/household/register/options");

  await page.getByRole("button", { name: fr.createHousehold.submit }).click();

  // Étape « Installer » : « Passer » mène à Aujourd'hui.
  await expect(page).toHaveURL((url) => url.pathname === "/installer");
  await expect(heading(fr.install.title)).toBeVisible();
  await page.getByRole("link", { name: fr.install.later }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expect(heading(fr.today.title)).toBeVisible();
  await expect(page.getByRole("img", { name: "Alex" })).toBeVisible();

  // L'onglet Foyer affiche le foyer et le membre connecté.
  await page
    .getByRole("navigation", { name: fr.tabs.label })
    .getByRole("link", { name: fr.tabs.household })
    .click();
  await expect(page.getByText("La maison des Martin")).toBeVisible();
  await expect(page.getByText("Alex", { exact: true })).toBeVisible();

  // Déconnexion, depuis le profil (avatar de l'en-tête) : retour à /bienvenue, qui propose
  // maintenant de se connecter.
  await page.getByRole("button", { name: fr.profile.open }).click();
  await page.getByRole("button", { name: fr.profile.logout }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/bienvenue");
  await expect(page.getByText(fr.welcome.joinHint)).toBeVisible();
  await expect(page.getByRole("link", { name: fr.welcome.createHousehold })).toBeHidden();
  await page.goto("/taches");
  await expect(page).toHaveURL((url) => url.pathname === "/bienvenue");

  // Une seconde création est refusée : 409 côté API, redirection côté écran.
  const second = await page.request.post("/api/household/register/options", {
    headers: { origin: baseURL ?? "" },
    data: { householdName: "Autre foyer", memberName: "Sam", timeZone: "Europe/Paris" },
  });
  expect(second.status()).toBe(409);
  await page.goto("/creer-foyer");
  await expect(page).toHaveURL((url) => url.pathname === "/bienvenue");

  // Reconnexion sans identifiant par l'autoremplissage (médiation conditionnelle) : l'authentificateur
  // virtuel répond tout seul, sans geste.
  await page.getByRole("link", { name: fr.welcome.signIn }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expect(page.getByRole("img", { name: "Alex" })).toBeVisible();

  // Reconnexion par le bouton « Se connecter avec une passkey » (sans autoremplissage).
  await logOut(page);
  await page.evaluate(() => {
    PublicKeyCredential.isConditionalMediationAvailable = () => Promise.resolve(false);
  });
  await page.getByRole("link", { name: fr.welcome.signIn }).click();
  await expect(heading(fr.login.title)).toBeVisible();
  await page.getByRole("button", { name: fr.login.signIn }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expect(page.getByRole("img", { name: "Alex" })).toBeVisible();

  // Connecté, les écrans d'entrée renvoient à l'accueil.
  for (const path of ["/bienvenue", "/connexion", "/creer-foyer"]) {
    await page.goto(path);
    await expect(page).toHaveURL((url) => url.pathname === "/");
  }
});
