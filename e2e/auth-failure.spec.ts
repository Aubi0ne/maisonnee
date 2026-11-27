import { expect, test } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { demoBaseUrl } from "./session";

// L'instance demo a déjà un foyer : /connexion est accessible sans rien créer.
test.use({ baseURL: demoBaseUrl });

test("un échec réseau à la connexion affiche un message et permet de réessayer", async ({
  page,
}) => {
  await page.addInitScript(() => {
    PublicKeyCredential.isConditionalMediationAvailable = () => Promise.resolve(false);
  });
  await page.route("**/api/auth/login/options", (route) => route.abort());
  await page.goto("/connexion");
  await expect(page.getByRole("heading", { level: 1, name: fr.login.title })).toBeVisible();

  await page.getByRole("button", { name: fr.login.signIn }).click();
  await expect(page.getByRole("alert")).toHaveText(fr.login.failed);
  await expect(page.getByRole("button", { name: fr.login.retry })).toBeEnabled();
});
