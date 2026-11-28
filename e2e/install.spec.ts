import { expect } from "@playwright/test";
import { fr } from "../src/web/lib/i18n/fr";
import { demoBaseUrl, signedInTest as test } from "./session";

test.use({ baseURL: demoBaseUrl });

const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const FIREFOX_DESKTOP = "Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0";

const heading = (page: import("@playwright/test").Page, name: string) =>
  page.getByRole("heading", { level: 1, name });

test("sur iPhone (Safari), l'étape Installer explique « Partager → Sur l'écran d'accueil »", async ({
  page,
}) => {
  await page.goto("/installer");

  await expect(heading(page, fr.install.title)).toBeVisible();
  await expect(page.getByText(fr.install.ios.share)).toBeVisible();
  await expect(page.getByText(fr.install.ios.addToHome)).toBeVisible();
  await expect(page.getByRole("img", { name: fr.install.ios.shareIcon })).toBeVisible();
  await expect(page.getByRole("img", { name: fr.install.ios.addIcon })).toBeVisible();
  await expect(page.getByText(fr.install.ios.faceId)).toBeVisible();
  await expect(page.getByRole("button", { name: fr.install.install })).toBeHidden();

  await page.getByRole("link", { name: fr.install.later }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expect(heading(page, fr.today.title)).toBeVisible();
});

/** Rejoue l'événement Chromium `beforeinstallprompt` ; `choice` décide de l'issue de l'invite. */
const offerInstallPrompt = (
  page: import("@playwright/test").Page,
  choice: "accepted" | "dismissed" | "error",
) =>
  page.evaluate((outcome) => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt: () => {
        (window as unknown as { promptOpened: boolean }).promptOpened = true;
        return outcome === "error" ? Promise.reject(new Error("prompt")) : Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome: outcome === "error" ? "dismissed" : outcome }),
    });
    window.dispatchEvent(event);
  }, choice);

test.describe("Android et Chromium", () => {
  test.use({ userAgent: ANDROID_CHROME });

  test("« Installer » ouvre l'invite native capturée, puis mène à Aujourd'hui", async ({
    page,
  }) => {
    await page.goto("/installer");
    await expect(page.getByText(fr.install.unsupported)).toBeVisible();

    // Chromium émet `beforeinstallprompt` une fois, avant que l'écran n'existe : l'app le garde.
    await offerInstallPrompt(page, "accepted");
    await page.getByRole("button", { name: fr.install.install }).click();

    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(heading(page, fr.today.title)).toBeVisible();
    expect(
      await page.evaluate(() => (window as unknown as { promptOpened?: boolean }).promptOpened),
    ).toBe(true);
  });

  for (const choice of ["dismissed", "error"] as const) {
    test(`invite ${choice === "dismissed" ? "refusée" : "en échec"} : l'écran le dit, sans parler de navigateur non compatible`, async ({
      page,
    }) => {
      await page.goto("/installer");
      await offerInstallPrompt(page, choice);
      await page.getByRole("button", { name: fr.install.install }).click();

      await expect(page.getByText(fr.install.dismissed)).toBeVisible();
      await expect(page.getByText(fr.install.unsupported)).toBeHidden();
      await expect(page.getByRole("button", { name: fr.install.installing })).toBeHidden();
      await page.getByRole("link", { name: fr.install.continue }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/");
    });
  }
});

test.describe("navigateur non compatible", () => {
  test.use({ userAgent: FIREFOX_DESKTOP });

  test("un message court et « Continuer » mènent à Aujourd'hui", async ({ page }) => {
    // Chromium peut émettre l'invite pour de bon : ce navigateur-là ne doit pas la proposer.
    await page.addInitScript(() =>
      window.addEventListener("beforeinstallprompt", (e) => e.stopImmediatePropagation(), true),
    );
    await page.goto("/installer");

    await expect(page.getByText(fr.install.unsupported)).toBeVisible();
    await expect(page.getByRole("button", { name: fr.install.install })).toBeHidden();
    await page.getByRole("link", { name: fr.install.continue }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
  });
});

test("l'app déjà installée (display-mode: standalone) passe directement à Aujourd'hui", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query === "(display-mode: standalone)"
        ? Object.create(matchMedia("all"), { matches: { value: true }, media: { value: query } })
        : matchMedia(query);
  });

  await page.goto("/installer");

  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expect(heading(page, fr.today.title)).toBeVisible();
});

test("sans session, /installer renvoie sur /bienvenue", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL: baseURL ?? "" });
  const page = await context.newPage();

  await page.goto("/installer");

  await expect(page).toHaveURL((url) => url.pathname === "/bienvenue");
  await context.close();
});

test("le manifest est servi et le service worker ne précharge que le shell, jamais /api", async ({
  page,
}) => {
  const manifestRes = await page.request.get("/manifest.webmanifest");
  expect(manifestRes.status()).toBe(200);
  const manifest = (await manifestRes.json()) as {
    name: string;
    lang: string;
    start_url: string;
    display: string;
    icons: { sizes: string; purpose?: string }[];
  };
  expect(manifest).toMatchObject({
    name: "Maisonnée",
    lang: "fr",
    start_url: "/",
    display: "standalone",
  });
  expect(manifest.icons.map((icon) => `${icon.sizes}:${icon.purpose}`)).toEqual(
    expect.arrayContaining(["192x192:any", "512x512:any", "512x512:maskable"]),
  );
  const swRes = await page.request.get("/sw.js");
  expect(swRes.status()).toBe(200);
  expect(swRes.headers()["cache-control"]).toBe("no-cache");

  // Le service worker s'installe en production : on attend qu'il contrôle la page, puis on déclenche
  // des appels d'API pour prouver qu'aucun n'est mis en cache.
  await page.goto("/");
  await heading(page, fr.today.title).waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => fetch("/api/me"));

  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) urls.push(new URL(request.url).pathname);
    }
    return urls;
  });
  expect(cached).toContain("/index.html");
  expect(cached.some((path) => /^\/assets\/.+\.js$/.test(path))).toBe(true);
  expect(cached.some((path) => /^\/assets\/.+\.css$/.test(path))).toBe(true);
  expect(cached).toContain("/icon-192.png");
  expect(cached).toContain("/apple-touch-icon.png");
  expect(cached.filter((path) => path.startsWith("/api"))).toEqual([]);
});
