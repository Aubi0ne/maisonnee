# Front : React 19 + React Compiler, TanStack Router/Query, Tailwind 4 + shadcn/ui (Base UI), Motion

React 19.3 avec le React Compiler (mémoïsation automatique), TanStack Router (routes fichiers typées,
paramètres de recherche validés), TanStack Query (cache serveur, mises à jour optimistes, mutations
en pause hors-ligne). Le design system est **possédé** dans le repo : composants shadcn/ui sur
primitives Base UI (accessibilité éprouvée) restylés par nos tokens Tailwind 4 (`@theme`, OKLCH),
animations à ressort et gestes (swipe, drag de sheet) avec Motion. Objectif : un rendu du niveau
des apps Apple/Google, ce que Material Web (Lit) de Mentalow ne permettait pas sans lutter.

Status: accepted

Considered Options:
- Lit + Material Web (Mentalow) : look Material 2 figé, DOM impératif, peu de primitives accessibles.
- SolidJS / Svelte 5 : plus légers, mais écosystème de primitives accessibles et d'animation moins riche.
- Ionic : composants « natifs » datés et lourds, thème difficile à rendre premium.
