import type { Theme } from "../../modules/household";

/** Clé localStorage du thème de l'appareil, lue aussi par le script inline d'`index.html`. */
export const THEME_STORAGE_KEY = "maisonnee.theme";

/**
 * Applique le thème tout de suite et en garde une copie locale, que le script d'`index.html` relit
 * avant le premier rendu (pas de flash). `auto` : pas de copie, l'appareil décide. Le thème du
 * serveur est la référence ; cette copie ne sert qu'à démarrer sans clignoter.
 */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === "auto") delete root.dataset["theme"];
  else root.dataset["theme"] = theme;
  try {
    if (theme === "auto") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Stockage indisponible (navigation privée…) : le thème reste appliqué pour cette session.
  }
}
