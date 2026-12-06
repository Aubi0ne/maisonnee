// Ouvre un écran du registre `e2e/screens.ts` comme le fait l'app : thème forcé par `data-theme`
// (préférence de l'appareil) et `colorScheme`, session d'Alex posée sans WebAuthn, horloge figée sur
// la démo. Partagé par `bun run shots` (captures) et le spec axe (contrôle d'accessibilité).
import { expect, type Page } from "@playwright/test";
import { DEMO_FROZEN_NOW } from "../scripts/seed/frozenNow";
import { THEME_STORAGE_KEY } from "../src/web/lib/theme";
import type { Screen, ScreenContext } from "./screens";
import { setSessionCookie } from "./session";

export type ScreenInstance = {
  baseUrl: string;
  sessionToken?: string | undefined;
  context?: ScreenContext | undefined;
};

export async function openScreen(
  page: Page,
  screen: Screen,
  theme: "light" | "dark",
  instance: ScreenInstance,
): Promise<void> {
  if (screen.auth === "alex") {
    if (!instance.sessionToken) {
      throw new Error(`Aucune session d'Alex pour l'instance « ${screen.instance} ».`);
    }
    await setSessionCookie(page, instance.sessionToken, instance.baseUrl);
  }
  // Playwright tourne sous Node (sans `Temporal` global) ; `setFixedTime` accepte l'ISO UTC sans `Date`.
  await page.clock.setFixedTime(DEMO_FROZEN_NOW);
  await page.emulateMedia({ colorScheme: theme });
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
    key: THEME_STORAGE_KEY,
    value: theme,
  });

  const path =
    typeof screen.path === "function" ? screen.path(instance.context ?? {}) : screen.path;
  await page.goto(new URL(path, instance.baseUrl).href);
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await page.waitForLoadState("networkidle");
  await screen.prepare?.(page);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}
