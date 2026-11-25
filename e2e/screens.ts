// Registre des écrans capturés par `bun run shots` (revue de design, docs/agents/design-review.md).
// Un ticket UI n'a qu'à ajouter ses entrées ici : chaque écran est capturé en clair et en sombre
// dans `$SHOTS_DIR/<nom>-light.png` et `$SHOTS_DIR/<nom>-dark.png`.
import type { Page } from "@playwright/test";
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
];
