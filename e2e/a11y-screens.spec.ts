// Contrôle axe de chaque écran du registre `e2e/screens.ts`, en clair et en sombre, sur les
// instances dédiées fournies par `bun run e2e` (scripts/with-server.ts, A11Y_INSTANCES) : les autres
// parcours mutent leurs instances en parallèle (création de foyer, invitations…).
import { test } from "@playwright/test";
import type { InstanceHandle } from "../scripts/lib/instances";
import type { Instance } from "../scripts/seed";
import { assertNoA11yViolations } from "./a11y";
import { openScreen } from "./screen";
import { screens } from "./screens";

const instances: Partial<Record<Instance, InstanceHandle>> = JSON.parse(
  process.env["A11Y_INSTANCES"] ?? "{}",
);

for (const screen of screens) {
  for (const theme of ["light", "dark"] as const) {
    test(`${screen.name}-${theme}`, async ({ page }) => {
      const instance = instances[screen.instance];
      if (!instance) {
        throw new Error(
          `Aucun serveur pour l'instance « ${screen.instance} » : lancer \`bun run e2e\`.`,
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
      await assertNoA11yViolations(page);
    });
  }
}
