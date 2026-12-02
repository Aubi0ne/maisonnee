# <Nom de l'écran>

<!-- Copier ce fichier vers docs/features/<écran>.md. Les cinq sections sont obligatoires :
     bun run check échoue sans elles. -->

## Ce que ça fait

3 à 5 lignes, du point de vue du foyer. Pas de composants, pas de routes, pas de noms de fichiers.

## Preuves

| Critère | Commande | Preuve attendue |
| --- | --- | --- |
| Ce qui doit être vrai, en une phrase | `bun test src/.../tests/....test.ts` | Ce que la sortie doit montrer |
| Un parcours complet | `bun run e2e` | Le nom du test Playwright qui passe |
| L'apparence | `bun run shots` | Les captures `$SHOTS_DIR/<écran>-{light,dark}.png` |

## Écrans

- `nom-de-l-ecran` (nom exact dans `e2e/screens.ts`, entre backticks)

## Hors périmètre

Ce que cette carte ne couvre pas, et le ticket qui le portera (`#N`).

## Risques connus

Comportements fragiles, findings non corrigés, limites assumées. Une ligne par risque, avec la
preuve qui le surveille — ou la mention explicite qu'aucune ne le fait encore.
