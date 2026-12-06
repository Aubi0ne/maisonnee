// Captures du registre `screens.ts`, lancées par `bun run shots` (scripts/shots.ts) qui fournit les
// instances (base seedée + serveur) via SHOTS_INSTANCES. Le thème et la session sont posés par
// `openScreen`, commun avec le spec axe.
import { expect, test } from "@playwright/test";
import { join } from "node:path";
import type { Instance } from "../scripts/seed";
import type { InstanceHandle } from "../scripts/lib/instances";
import { openScreen } from "./screen";
import { screens } from "./screens";

const SHOTS_DIR = process.env["SHOTS_DIR"] ?? "test-results/shots";
const instances: Partial<Record<Instance, InstanceHandle>> = JSON.parse(
  process.env["SHOTS_INSTANCES"] ?? "{}",
);

for (const screen of screens) {
  for (const theme of ["light", "dark"] as const) {
    test(`${screen.name}-${theme}`, async ({ page }) => {
      const instance = instances[screen.instance];
      if (!instance) {
        throw new Error(
          `Aucun serveur pour l'instance « ${screen.instance} » : lancer \`bun run shots\`.`,
        );
      }
      await openScreen(page, screen, theme, {
        baseUrl: instance.baseUrl,
        sessionToken: instance.sessionToken,
        context: {
          invitationToken: instance.invitationToken,
          recoveryToken: instance.recoveryToken,
        },
      });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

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
