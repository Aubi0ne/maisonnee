# Gouvernance : seules les règles passent par une proposition

La spec (§4.5) soumet toute création ou modification à validation. On restreint la **proposition**
aux changements de **règle** : création de routine, rythme, délai max, échéance, owner, étapes,
poids, suppression. Titre, emoji, notes et une ponctuelle créée pour soi ou dans l'inbox sont des
**changements directs** : les faire attendre 48 h serait de la friction sans enjeu de charge. Une
proposition qui donne une tâche à un membre ne peut être acceptée **que par lui** ; sinon, tout autre
membre (ou tout autre admin en règle `admins`). Une seule proposition en attente par tâche ; elle
stocke un **patch** appliqué sur l'état courant à l'acceptation (explicite ou tacite à 48 h). Dans un
foyer d'un seul membre, tout est direct.

Status: accepted

Considered Options:
- Tout en proposition (lettre de la spec) : « appeler le plombier » pour soi attendrait l'autre.
- État cible complet plutôt que patch : écraserait les changements directs faits entre-temps.
- N'importe quel autre membre valide, même pour une attribution : on pourrait se voir coller une tâche.

Consequences:
- Heures calmes et règle de validation sont des réglages du foyer, modifiés directement par un admin.
- Une routine proposée n'apparaît pas dans Aujourd'hui avant acceptation.
