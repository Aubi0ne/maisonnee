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
  /** Exécutée après le chargement et avant la capture (attente, clic, ouverture de sheet…). */
  prepare?: (page: Page) => Promise<void>;
};

export const screens: readonly Screen[] = [
  {
    name: "accueil",
    path: "/",
    instance: "demo",
    auth: "none",
    prepare: (page) => page.getByRole("heading", { level: 1, name: fr.app.name }).waitFor(),
  },
];
