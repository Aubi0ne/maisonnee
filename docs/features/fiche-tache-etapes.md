# Fiche tâche — étapes

Ticket : #34 · Glossaire : Étape, Étape en cours, Cycle, Décocher · ADR 0015.

## Ce que ça fait

Une routine peut se découper en 2 à 10 étapes ordonnées, chacune avec son owner et un délai après la
précédente (« dans la foulée » = jamais en retard). Aujourd'hui montre l'anneau `k/n`, l'étape en
cours et son badge ⏰ ; la fiche liste les étapes et permet de cocher ou décocher en cascade. La
dernière étape valide la routine, la décoche rouvre le cycle et annule la validation du jour. Ajouter,
retirer ou réordonner les étapes remet le cycle en cours à zéro ; le modèle « Lessive » est proposé à
la création.

## Preuves

| Critère | Commande | Preuve attendue |
| --- | --- | --- |
| Cocher k coche 1..k, décocher k décoche k..n | `bun test src/modules/tasks/tests/steps.test.ts` | Les propriétés de cascade passent |
| La dernière étape valide la routine et la décoche du jour l'annule ; un jour passé répond 409 | `bun test src/server/tests/task-steps.test.ts` | Les cas `check` / `uncheck` passent |
| Un délai nul n'est jamais en retard et un retard d'étape ne met pas la routine en retard | `bun test src/modules/tasks/tests/steps.test.ts` | `un délai nul…` et `un retard d'étape…` passent |
| Le cycle suit l'owner de l'étape en cours en filtre Moi, et reste visible en Foyer | `bun run e2e` | `pendant un cycle, la portée Moi suit l'owner de l'étape en cours ; Foyer la montre à tous` passe |
| Valider une étape, annuler par le toast, puis décocher depuis la fiche | `bun run e2e` | `e2e/sequential-tasks.spec.ts` passe |
| Éditer les étapes remet le cycle à zéro ; retirer un membre transfère ses étapes | `bun test src/server/tests/task-steps.test.ts` | `modifier la liste d'étapes…` et `retirer un membre…` passent |
| L'apparence claire et sombre est conforme | `bun run shots` | `fiche-tache-etapes-{light,dark}.png`, `aujourd-hui-{light,dark}.png` et `catalogue-{light,dark}.png` |

## Écrans

- `aujourd-hui`
- `fiche-tache-etapes`
- `catalogue`

## Hors périmètre

- Notifications push d'étape en retard : vague 3.
- « Ça urge » : vague 3.
- Prorata des étapes dans les jauges d'équité : vague 3.

## Risques connus

- Un retard d'étape est calculé à l'instant de la réponse : sans rechargement, le badge ⏰ n'apparaît
  qu'au prochain geste ou rafraîchissement (aucun minuteur dédié).
- Les coches d'étapes retirées restent dans l'activité mais leur libellé devient « une étape
  retirée » : la carte ne promet pas de reconstituer l'ancienne liste.
- Le filtre « Moi » d'Aujourd'hui suit l'owner de l'étape en cours (couvert par le test E2E) ; un
  changement du calcul de portée casserait aussi l'avatar owner en mode Foyer.
