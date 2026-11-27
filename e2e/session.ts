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

/**
 * Instance `demo` (foyer des Martin, lancée par `bun scripts/with-server.ts`) et session d'Alex :
 * l'URL à passer à `test.use({ baseURL })` et un `test` dont le navigateur est connecté comme Alex.
 */
export const demoBaseUrl = process.env["DEMO_BASE_URL"];
const demoToken = process.env["DEMO_SESSION_TOKEN"];

export const signedInTest = base.extend({
  page: async ({ page, baseURL }, use) => {
    if (!baseURL || !demoToken) {
      throw new Error("Instance demo absente : lancer via `bun run e2e` (scripts/with-server.ts).");
    }
    await setSessionCookie(page, demoToken, baseURL);
    await use(page);
  },
});
