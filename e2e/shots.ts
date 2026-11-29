// Captures du registre `screens.ts`, lancées par `bun run shots` (scripts/shots.ts) qui fournit un
// serveur par instance via SHOTS_BASE_URLS. Thème forcé par `data-theme` (préférence de l'appareil,
// comme dans l'app) et par `colorScheme`.
import { expect, test } from "@playwright/test";
import { join } from "node:path";
import type { Instance } from "../scripts/seed";
import { DEMO_FROZEN_NOW } from "../scripts/seed/frozenNow";
import { THEME_STORAGE_KEY } from "../src/web/lib/theme";
import { screens } from "./screens";
import { setSessionCookie } from "./session";

const SHOTS_DIR = process.env["SHOTS_DIR"] ?? "test-results/shots";
const baseUrls: Partial<Record<Instance, string>> = JSON.parse(
  process.env["SHOTS_BASE_URLS"] ?? "{}",
);

const sessions: Partial<Record<Instance, string>> = JSON.parse(
  process.env["SHOTS_SESSIONS"] ?? "{}",
);
const invitationTokens: Partial<Record<Instance, string>> = JSON.parse(
  process.env["SHOTS_INVITATIONS"] ?? "{}",
);

const recoveryTokens: Partial<Record<Instance, string>> = JSON.parse(
  process.env["SHOTS_RECOVERIES"] ?? "{}",
);

for (const screen of screens) {
  for (const theme of ["light", "dark"] as const) {
    test(`${screen.name}-${theme}`, async ({ page }) => {
      const baseUrl = baseUrls[screen.instance];
      if (!baseUrl) {
        throw new Error(
          `Aucun serveur pour l'instance « ${screen.instance} » : lancer \`bun run shots\`.`,
        );
      }
      if (screen.auth === "alex") {
        const token = sessions[screen.instance];
        if (!token) {
          throw new Error(`Aucune session d'Alex pour l'instance « ${screen.instance} ».`);
        }
        await setSessionCookie(page, token, baseUrl);
      }
      // Playwright tourne sous Node (sans `Temporal` global) ; `setFixedTime` accepte l'ISO UTC sans `Date`.
      await page.clock.setFixedTime(DEMO_FROZEN_NOW);
      await page.emulateMedia({ colorScheme: theme });
      await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
        key: THEME_STORAGE_KEY,
        value: theme,
      });

      const path =
        typeof screen.path === "function"
          ? screen.path({
              invitationToken: invitationTokens[screen.instance],
              recoveryToken: recoveryTokens[screen.instance],
            })
          : screen.path;
      await page.goto(new URL(path, baseUrl).href);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.waitForLoadState("networkidle");
      await screen.prepare?.(page);
      await page.evaluate(async () => {
        await document.fonts.ready;
      });

      if (screen.fullPage) {
        // Les éléments fixes (barre d'onglets) restent sinon à leur place dans la 1re fenêtre :
        // on agrandit la fenêtre à la hauteur de la page pour qu'ils finissent tout en bas.
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        const viewport = page.viewportSize();
        if (viewport) await page.setViewportSize({ width: viewport.width, height });
      }

      await page.screenshot({
        path: join(SHOTS_DIR, `${screen.name}-${theme}.png`),
        fullPage: screen.fullPage ?? false,
      });
    });
  }
}
