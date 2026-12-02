# Onglet Tâches, fiche tâche, activité et suppression douce

Ticket : #33 · Glossaire : Tâche supprimée, Activité, Ancien membre · ADR 0015, 0016.

## Ce que ça fait

Le foyer retrouve toutes ses tâches dans un onglet : il cherche par titre, regroupe par owner ou par
statut, et déplie les tâches terminées. Un tap sur une ligne ouvre la fiche — détails, notes, règle,
poids, activité récente, validation ou annulation du jour. « Modifier » remplace la fiche par le
formulaire de tâche pré-rempli (#32) ; le `+` de l'en-tête ouvre le formulaire de création. Supprimer
passe par une confirmation et laisse un toast « Annuler » qui restaure la tâche et son historique ; la
suppression est douce et idempotente.

## Preuves

| Critère | Commande | Preuve attendue |
| --- | --- | --- |
| Les tâches supprimées sont exclues et les ponctuelles terminées exposées | `bun test src/server/tests/task-activity.test.ts` | Les cas `GET /api/tasks` passent |
| L'activité rend les 20 dernières validations, acteur retiré compris | `bun test src/server/tests/task-activity.test.ts` | Les cas `GET /api/tasks/:id/activity` passent |
| Suppression et restauration idempotentes, activité préservée | `bun test src/server/tests/task-activity.test.ts` | Les cas `DELETE` / `POST restore` passent |
| Recherche sans casse ni accents, regroupements et « Terminées » | `bun run e2e` | `e2e/tasks-management.spec.ts` passe |
| La fiche affiche les notes et « Modifier » ouvre le formulaire pré-rempli ; fermer revient à l'onglet | `bun run e2e` | `la fiche ouverte depuis Tâches montre notes et activité, et « Modifier » ouvre le formulaire pré-rempli` passe |
| Le `+` de l'onglet Tâches ouvre le formulaire de création | `bun run e2e` | `le + de l'onglet Tâches ouvre le formulaire de création` passe |
| Une modification depuis la fiche est enregistrée sans changer le type | `bun run e2e` | `modifier une tâche existante, sans pouvoir changer son type` (`e2e/task-form.spec.ts`) passe |
| Le catalogue de tâches reste trié et filtré | `bun test src/modules/tasks/tests/catalog.test.ts` | Les propriétés passent |
| Les deux écrans sont capturés en clair et en sombre | `bun run shots` | `taches-{light,dark}.png` et `fiche-tache-{light,dark}.png` |

## Écrans

- `taches`
- `fiche-tache`

## Hors périmètre

- Le formulaire de création et d'édition lui-même (champs, validation) : ticket #32 ; la fiche et
  l'onglet ne font que l'ouvrir (`?tache=<id>`, `?tache=nouvelle`).
- Les routines séquentielles et les étapes : ticket #34.
- Rappels, notifications et « Ça urge » : vague 3.

## Risques connus

- Le test de suppression recharge `/taches` : le toggle « Terminées » n'existe qu'une fois les tâches
  chargées. Corrigé en attendant sa visibilité (10 s) ; à revoir si l'écran gagne un autre état de
  chargement.
- L'activité affiche l'acteur même retiré du foyer : la fiche doit continuer à le nommer sans exposer
  ses passkeys (couvert par `tasks-management.spec.ts`).
- La fiche est aussi atteignable depuis Aujourd'hui (`?fiche=<id>`) : un changement de la ligne
  d'Aujourd'hui peut casser l'ouverture de la fiche sans casser `/taches`.
- « Modifier » remplace l'entrée d'historique de la fiche par celle du formulaire : fermer le
  formulaire revient là où la fiche avait été ouverte. Un lien direct `?fiche=<id>` suivi de
  « Modifier » ferme le formulaire en retirant le paramètre, sans quitter l'app.
