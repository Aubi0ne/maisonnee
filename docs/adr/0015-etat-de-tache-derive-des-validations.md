# État d'une tâche dérivé de ses validations (pas de « dernière fois » stockée)

Une validation (et chaque coche d'étape) est une ligne immuable : qui, quand, coup de main ou non,
identifiant **généré par le client**. Annuler ne supprime rien : la ligne est marquée annulée.
Échéance, retard, cycle en cours et « dernière fois » ne sont jamais stockés : le domaine pur les
recalcule à partir des validations non annulées, de la règle de la tâche et de l'instant courant
(fuseau du foyer). Ainsi « annuler restaure l'état exact d'avant » (spec §4.2) est vrai par
construction et vérifiable en test de propriétés, et l'identifiant client rend idempotent le rejeu
hors-ligne prévu par l'ADR 0006 sans migration ultérieure.

Status: accepted

Considered Options:
- Champs mutables `lastDoneAt` / `currentStep` sur la tâche, mis à jour à chaque geste (Mentalow) :
  l'annulation doit alors reconstituer l'état précédent à la main, source de bugs (validation
  précédente du jour perdue).

Consequences:
- `GET /api/tasks` renvoie, pour chaque tâche, sa dernière validation non annulée **quel que soit
  son âge**, les coches du cycle en cours et toutes les validations du jour (annulées comprises,
  pour l'affichage barré). Jamais de troncature par fenêtre de temps.
- Le client calcule Aujourd'hui et Tâches avec les mêmes fonctions pures que le serveur, qui les
  réapplique pour valider chaque mutation.
