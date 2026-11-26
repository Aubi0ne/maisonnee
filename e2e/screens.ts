// Registre des écrans capturés par `bun run shots` (revue de design, docs/agents/design-review.md).
// Un ticket UI n'a qu'à ajouter ses entrées ici : chaque écran est capturé en clair et en sombre
// dans `$SHOTS_DIR/<nom>-light.png` et `$SHOTS_DIR/<nom>-dark.png`.
import type { Locator, Page } from "@playwright/test";
import type { Instance } from "../scripts/seed";
import { fr } from "../src/web/lib/i18n/fr";

/** Session injectée avant la capture. `none` seulement pour l'instant : le cookie d'un membre du
 * seed sera branché par T4. */
export type ScreenAuth = "none";

export type Screen = {
  /** Nom de fichier : `<name>-<thème>.png` (unique). */
  name: string;
  /** Chemin de l'écran dans la PWA. */
  path: string;
  /** Base servie : `demo` (seedée) ou `empty` (seulement migrée). */
  instance: Instance;
  auth: ScreenAuth;
  /** Capture de toute la hauteur de la page (sinon : la fenêtre iPhone 15). */
  fullPage?: boolean;
  /** Exécutée après le chargement et avant la capture (attente, clic, ouverture de sheet…). */
  prepare?: (page: Page) => Promise<void>;
};

/** Attend le grand titre (h1) de l'écran. */
const title = (name: string) => (page: Page) =>
  page.getByRole("heading", { level: 1, name }).waitFor();

/**
 * Clique sur le bouton d'ouverture, puis attend que l'élément ouvert soit posé : même position et
 * opacité pleine sur plusieurs images consécutives (fin du ressort d'entrée).
 */
const openAndSettle = (button: string, opened: (page: Page) => Locator) => async (page: Page) => {
  await title(fr.catalogue.title)(page);
  await page.getByRole("button", { name: button }).click();
  await opened(page).evaluate(
    (element) =>
      new Promise<void>((resolve) => {
        let last = "";
        let stableFrames = 0;
        const tick = () => {
          const box = element.getBoundingClientRect();
          let opacity = 1;
          for (let node: Element | null = element; node; node = node.parentElement) {
            opacity *= Number(getComputedStyle(node).opacity);
          }
          const key = `${box.x},${box.y},${box.width},${box.height},${opacity}`;
          stableFrames = key === last && opacity === 1 ? stableFrames + 1 : 0;
          last = key;
          if (stableFrames >= 5) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
};

export const screens: readonly Screen[] = [
  { name: "aujourdhui", path: "/", instance: "demo", auth: "none", prepare: title(fr.today.title) },
  {
    name: "taches",
    path: "/taches",
    instance: "demo",
    auth: "none",
    prepare: title(fr.tasks.title),
  },
  {
    name: "agenda",
    path: "/agenda",
    instance: "demo",
    auth: "none",
    prepare: title(fr.agenda.title),
  },
  {
    name: "foyer",
    path: "/foyer",
    instance: "demo",
    auth: "none",
    prepare: title(fr.household.title),
  },
  {
    name: "catalogue",
    path: "/_catalogue",
    instance: "demo",
    auth: "none",
    fullPage: true,
    prepare: title(fr.catalogue.title),
  },
  {
    name: "catalogue-sheet",
    path: "/_catalogue",
    instance: "demo",
    auth: "none",
    prepare: openAndSettle(fr.catalogue.sheet.openMedium, (page) =>
      page.getByRole("dialog", { name: fr.catalogue.sheet.title }),
    ),
  },
  {
    name: "catalogue-toast",
    path: "/_catalogue",
    instance: "demo",
    auth: "none",
    prepare: openAndSettle(fr.catalogue.toast.validate, (page) =>
      page
        .getByRole("status", { name: fr.toast.region })
        .getByRole("button", { name: fr.common.undo }),
    ),
  },
];
