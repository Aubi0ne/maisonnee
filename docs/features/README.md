# Cartes de feature

Une carte par **écran** (ou par capacité visible) : ce qui doit être vrai, et **la commande qui le
prouve**. C'est la version exécutable d'un critère d'acceptation — un agent peut se vérifier seul,
et une revue humaine peut valider sans lire le code.

- Copier `_template.md` vers `docs/features/<écran>.md` (nom du fichier = nom d'écran de
  `e2e/screens.ts`, quand il y en a un).
- Chaque ligne de `## Preuves` porte une commande **exécutable** (`bun test …`, `bun run e2e`,
  `bun run shots`, `bun run features`…). `bun run check` refuse une carte qui cite un script, un
  fichier ou un écran inexistant.
- La carte décrit le **comportement**, pas l'implémentation : elle doit survivre à un refactoring.
- Un écran sans carte est signalé (pas bloquant) par `bun run features` : c'est une dette, pas une
  faute.

Une carte se met à jour **dans le même ticket** que le comportement qu'elle décrit.
