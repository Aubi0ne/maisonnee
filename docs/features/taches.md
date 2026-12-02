# Onglet Tâches, fiche tâche, activité et suppression douce

Ticket : #33 · Glossaire : Tâche supprimée, Activité, Ancien membre · ADR 0015, 0016.

## Comportement attendu
- `GET /api/tasks` exclut les tâches supprimées et expose les ponctuelles terminées (validation non
  annulée) pour la section « Terminées ».
- `GET /api/tasks/:id/activity` rend les 20 dernières validations de la tâche, de la plus récente à
  la plus ancienne (coups de main, annulations barrées), avec le membre acteur même retiré du foyer ;
  seule une validation non annulée du jour du foyer est `cancellable`.
- `DELETE /api/tasks/:id` pose `deleted_at` (la première suppression fait foi) sans toucher à
  l'activité ; `POST /api/tasks/:id/restore` le retire. Les deux sont idempotents ; tout membre actif
  peut les appeler.
- Onglet Tâches (`/taches`) : recherche par titre insensible à la casse et aux accents, regroupement
  « Par owner » (défaut) ou « Par statut » (En retard · À faire · À jour), section repliable
  « Terminées », états chargement / vide / aucun résultat / erreur avec réessai.
- Fiche tâche (`?fiche=<id>`), ouverte au tap sur le corps d'une ligne d'Aujourd'hui (sans valider)
  ou de Tâches : détails, règle, poids, activité récente ; Valider ou Annuler la validation du jour,
  Modifier (`?tache=<id>`, formulaire du ticket #32), Supprimer → confirmation → toast « Annuler »
  qui restaure la tâche et son historique.

## Preuve
```sh
bun test src/server/tests/task-activity.test.ts src/modules/tasks/tests/catalog.test.ts
bun scripts/with-server.ts ./node_modules/.bin/playwright test --project=e2e tasks-management
```
Captures : `taches` et `fiche-tache` dans `e2e/screens.ts` (`just shots`).
