# Aujourd'hui

## Ce que ça fait

Le membre ouvre l'app et voit ce que le foyer doit faire aujourd'hui, en retard d'abord, puis à
faire, puis ce qui est fait. Il peut basculer entre **Moi** (ses tâches) et **Foyer** (tout le
monde, avec les avatars). Un tap valide une tâche, un glissement vers la droite aussi ; les deux
laissent un toast « Annuler » pendant 5 secondes. Une validation anticipée couvre le prochain jour
prévu et n'est pas proposée deux fois. Une routine séquentielle montre son anneau `k/n` et l'étape
en cours ; un tap valide cette étape, le corps de la ligne ouvre la fiche.

## Preuves

| Critère | Commande | Preuve attendue |
| --- | --- | --- |
| La date est celle du foyer et la bascule Moi / Foyer change les lignes | `bun run e2e` | `Aujourd'hui affiche la date du foyer et bascule entre Moi et Foyer` passe |
| Valider puis « Annuler » restaure l'état exact | `bun run e2e` | `valider une tâche puis « Annuler » dans le toast restaure l'état exact` passe |
| Un glissement court ou vertical ne valide pas | `bun run e2e` | `un glissement vers la droite valide au-delà du seuil et ignore un swipe court` passe |
| L'écran fonctionne sans `Temporal` natif (polyfill navigateur) | `bun run e2e` | `Aujourd'hui fonctionne via le polyfill lorsque Temporal est absent du navigateur` passe |
| L'état d'une tâche est dérivé des validations (pas stocké) | `bun test src/modules/tasks/tests/rules.test.ts` | Les propriétés de couverture et de parité client/serveur passent |
| Valider est idempotent et atomique côté serveur | `bun test src/server/tests/tasks.test.ts` | `201` puis `200` sur la même tâche, `409` sur une autre tâche |
| Une routine séquentielle suit l'étape en cours et son owner en filtre Moi | `bun run e2e` | `pendant un cycle, la portée Moi suit l'owner de l'étape en cours ; Foyer la montre à tous` passe |
| L'apparence claire et sombre est conforme | `bun run shots` | `aujourd-hui-{light,dark}.png` et `aujourd-hui-foyer-{light,dark}.png` sont produites |

## Écrans

- `aujourd-hui`
- `aujourd-hui-foyer`

## Hors périmètre

- Créer et modifier une tâche : #32.
- Onglet Tâches, fiche et historique : #33.
- « Ça urge », rappels et notifications : vague 3.

## Risques connus

- **Accessibilité du bouton de validation** : `TaskRow` porte un `aria-label` qui masque la raison,
  le propriétaire et le déclencheur 🤖/🧠 aux lecteurs d'écran (finding R1-6 de #31, non corrigé au
  merge). Aucun test ne le surveille encore : prochain candidat à l'échelle de correction.
- **Geste de swipe** : corrigé pendant #31 (pente verticale et abandon du geste), couvert par le test
  E2E de la ligne « glissement ».
- **Fuseau du foyer** : l'écran dépend du fuseau (ADR 0008) ; une régression passerait par les
  propriétés de `rules.test.ts`, pas par le rendu.
