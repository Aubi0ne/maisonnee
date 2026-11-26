# Calibration des reviewers

Lu par chaque reviewer (`ticket-to-pr` → `review-full`) **avant** sa review. Mis à jour par le
workflow `review-retro` à partir de ce que l'humain a attrapé sur les MR **après** que les agents
les avaient déclarées CLEAN (via `pr-feedback`), et proposé en MR : c'est toi qui valides.

## Barème

- **blocking** : doit être corrigé avant merge. Bug, critère d'acceptation non satisfait, test qui
  ne casserait pas si le code était faux, violation d'une règle de `AGENTS.md` ou `docs/coding-standards.md`
  (ex. jour calculé en UTC au lieu du fuseau du foyer, couleur codée en dur hors tokens).
- **minor** : mérite d'être signalé, ne bloque pas (nommage, lisibilité, petite duplication).
- **pre_existing** : porte sur du code que la branche n'a pas modifié. Listé dans la MR, ne bloque jamais.
- Pas un finding : une pure question de goût.

## Ratés passés (exemples)

Format : *ce qu'il fallait signaler* → **sévérité attendue** → pourquoi.

_(aucun pour l'instant : alimenté par `review-retro`)_
