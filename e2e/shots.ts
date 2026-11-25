// Captures pour la revue de design (docs/agents/design-review.md) : `<écran>-<thème>.png` dans
// $SHOTS_DIR. Registre des écrans et seed démo : T1b.
import { expect, test } from "@playwright/test";
import { join } from "node:path";
import { fr } from "../src/web/lib/i18n/fr";

const SHOTS_DIR = process.env.SHOTS_DIR ?? "test-results/shots";

for (const theme of ["light", "dark"] as const) {
  test(`accueil-${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: fr.app.name })).toBeVisible();

    await page.screenshot({ path: join(SHOTS_DIR, `accueil-${theme}.png`) });
  });
}
