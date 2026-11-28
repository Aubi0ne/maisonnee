// Registre des écrans capturés par `bun run shots` (revue de design, docs/agents/design-review.md).
// Un ticket UI n'a qu'à ajouter ses entrées ici : chaque écran est capturé en clair et en sombre
// dans `$SHOTS_DIR/<nom>-light.png` et `$SHOTS_DIR/<nom>-dark.png`.
import { expect, type Locator, type Page } from "@playwright/test";
import type { Instance } from "../scripts/seed";
import { fr } from "../src/web/lib/i18n/fr";

/** Session injectée avant la capture : `none` (non connecté) ou le cookie `__Host-session` d'Alex,
 * membre du seed de l'instance `demo`, sans passer par WebAuthn. */
export type ScreenAuth = "none" | "alex";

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

/** Attend que l'élément soit posé : même position et opacité pleine sur plusieurs images (fin du ressort d'entrée). */
const settled = (element: Locator) =>
  element.evaluate(
    (node) =>
      new Promise<void>((resolve) => {
        let last = "";
        let stableFrames = 0;
        const tick = () => {
          const box = node.getBoundingClientRect();
          let opacity = 1;
          for (let current: Element | null = node; current; current = current.parentElement) {
            opacity *= Number(getComputedStyle(current).opacity);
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

/** Clique sur le bouton d'ouverture, puis attend que l'élément ouvert soit posé. */
const openAndSettle = (button: string, opened: (page: Page) => Locator) => async (page: Page) => {
  await title(fr.catalogue.title)(page);
  await page.getByRole("button", { name: button }).click();
  await settled(opened(page));
};

/** Le profil d'Alex, ouvert par `?profil` (la sheet de l'avatar), posé. */
const profileSheet = (page: Page) => page.getByRole("dialog", { name: fr.profile.title });

export const screens: readonly Screen[] = [
  {
    name: "bienvenue",
    path: "/bienvenue",
    instance: "demo",
    auth: "none",
    prepare: async (page) => {
      await title(fr.welcome.title)(page);
      await page.getByRole("link", { name: fr.welcome.signIn }).waitFor();
    },
  },
  {
    name: "creer-foyer",
    path: "/creer-foyer",
    instance: "empty",
    auth: "none",
    fullPage: true,
    prepare: title(fr.createHousehold.title),
  },
  {
    name: "connexion",
    path: "/connexion",
    instance: "demo",
    auth: "none",
    prepare: title(fr.login.title),
  },
  // Variante iOS : l'iPhone 15 de Playwright porte le user-agent de Safari.
  {
    name: "installer",
    path: "/installer",
    instance: "demo",
    auth: "alex",
    prepare: title(fr.install.title),
  },
  { name: "aujourdhui", path: "/", instance: "demo", auth: "alex", prepare: title(fr.today.title) },
  {
    name: "taches",
    path: "/taches",
    instance: "demo",
    auth: "alex",
    prepare: title(fr.tasks.title),
  },
  {
    name: "agenda",
    path: "/agenda",
    instance: "demo",
    auth: "alex",
    prepare: title(fr.agenda.title),
  },
  {
    name: "foyer",
    path: "/foyer",
    instance: "demo",
    auth: "alex",
    prepare: title(fr.household.title),
  },
  {
    name: "catalogue",
    path: "/_catalogue",
    instance: "demo",
    auth: "alex",
    fullPage: true,
    prepare: title(fr.catalogue.title),
  },
  {
    name: "catalogue-sheet",
    path: "/_catalogue",
    instance: "demo",
    auth: "alex",
    prepare: openAndSettle(fr.catalogue.sheet.openMedium, (page) =>
      page.getByRole("dialog", { name: fr.catalogue.sheet.title }),
    ),
  },
  {
    name: "catalogue-toast",
    path: "/_catalogue",
    instance: "demo",
    auth: "alex",
    prepare: openAndSettle(fr.catalogue.toast.validate, (page) =>
      page
        .getByRole("status", { name: fr.toast.region })
        .getByRole("button", { name: fr.common.undo }),
    ),
  },
  {
    name: "profil",
    path: "/?profil",
    instance: "demo",
    auth: "alex",
    prepare: async (page) => {
      await expect(profileSheet(page).getByText(fr.profile.passkeys.title)).toBeAttached();
      await settled(profileSheet(page));
    },
  },
  {
    name: "profil-teinte",
    path: "/?profil",
    instance: "demo",
    auth: "alex",
    prepare: async (page) => {
      await settled(profileSheet(page));
      const toggle = profileSheet(page).getByRole("button", { name: /^Teinte : / });
      await toggle.click();
      await profileSheet(page)
        .getByRole("radiogroup", { name: fr.profile.tint.choicesLabel })
        .waitFor();
      // Le chevron pivote : on attend la fin de sa rotation.
      await settled(toggle.locator("svg"));
    },
  },
];
