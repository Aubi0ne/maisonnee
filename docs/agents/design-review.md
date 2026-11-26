# Revue de design (tickets qui touchent l'UI : `src/web/`, `src/modules/*/web.tsx`, `lib/web/`)

Le workflow `ticket-to-pr` capture les écrans touchés (`bun run shots` → PNG iPhone 15, clair et
sombre, données de démo) puis un relecteur **distinct** les ouvre (outil Read sur chaque PNG) et les
compare à `docs/design/DESIGN.md`, `docs/design/tokens.css` et aux maquettes
`docs/design/mockups/*.png`. Ses findings entrent dans le même registre que la code review
(axe `design`) : un finding bloquant empêche la MR.

## Grille (chaque point non respecté = finding)

**Bloquant**
1. Texte tronqué, chevauchement, débordement horizontal, élément coupé par la barre d'onglets ou
   l'encoche (safe areas), contenu sous le FAB sans marge.
2. Contraste insuffisant (texte < 4,5:1, UI < 3:1) dans l'un des deux thèmes ; thème sombre oublié
   (fond blanc, texte noir codé en dur).
3. Couleur, rayon, espacement ou taille de police **hors tokens** (valeur codée en dur au lieu d'une
   variable / classe du thème).
4. Composant réinventé alors qu'il existe dans `src/web/components/ui/` (ex. bouton ou sheet maison).
5. État manquant pour un écran touché : vide, chargement (squelette), erreur.
6. Cible tactile < 44 px, action principale hors de portée du pouce, libellé d'icône seule absent.
7. Texte UI en anglais, ton culpabilisant (« oublié », rouge vif), ou texte en dur hors `i18n/fr.ts`.

**Mineur**
8. Écart d'alignement / de rythme vertical avec les maquettes (> 4 px), hiérarchie typographique
   discutable, icône Lucide d'un autre style, animation absente là où DESIGN.md en prévoit une.

## Ce que la revue n'est pas
Pas de goût personnel : un écart n'est un finding que s'il contredit DESIGN.md, les tokens, les
maquettes ou l'accessibilité. Proposer une amélioration hors de ces références = mineur au plus.
