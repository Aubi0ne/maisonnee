// Session d'un membre de démo posée sans WebAuthn : le cookie `__Host-session` (Secure, Path=/, sans
// Domain) que le serveur a émis au seed. Chromium l'accepte sur http://localhost.
import { test as base, type Page } from "@playwright/test";

export const SESSION_COOKIE_NAME = "__Host-session";

/**
 * Pose le cookie par CDP : `addCookies` de Playwright ajoute un `Domain`, que le préfixe `__Host-`
 * interdit. `Network.setCookie` avec une `url` seule crée un cookie « host-only ».
 */
export async function setSessionCookie(page: Page, token: string, baseUrl: string) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.setCookie", {
    name: SESSION_COOKIE_NAME,
    value: token,
    url: baseUrl,
    path: "/",
    secure: true,
    httpOnly: true,
    sameSite: "Lax",
  });
  await cdp.detach();
}

const demoToken = process.env["DEMO_SESSION_TOKEN"];
const taskFormToken = process.env["TASK_FORM_SESSION_TOKEN"];

/**
 * Un `test` dont le navigateur est connecté comme Alex sur l'instance servie pas `baseURL` : le
 * cookie de session est posé avant chaque page. L'instance est choisie par `test.use({ baseURL })`.
 */
function signedInAs(token: string | undefined) {
  return base.extend({
    page: async ({ page, baseURL }, use) => {
      if (!baseURL || !token) {
        throw new Error(
          "Instance de test absente : lancer via `bun run e2e` (scripts/with-server.ts).",
        );
      }
      await setSessionCookie(page, token, baseURL);
      await use(page);
    },
  });
}

/**
 * Instance `demo` (foyer des Martin avec ses tâches, lancée par `bun scripts/with-server.ts`) et
 * session d'Alex : l'URL à passer à `test.use({ baseURL })` et un `test` déjà connecté.
 */
export const demoBaseUrl = process.env["DEMO_BASE_URL"];
export const signedInTest = signedInAs(demoToken);

/**
 * Instance `tasks` (mêmes membres, sans tâche) : les parcours du formulaire de tâche y créent et
 * modifient librement, sans changer les listes observées sur `demo`.
 */
export const taskFormBaseUrl = process.env["TASK_FORM_BASE_URL"];
export const taskFormTest = signedInAs(taskFormToken);
