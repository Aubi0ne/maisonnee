# Temps réel par SSE + hors-ligne par file de mutations idempotentes

Le serveur publie sur `GET /api/events` (Server-Sent Events, par foyer) un événement léger à chaque
changement (`task.updated`, `activity.created`…) ; le client invalide les requêtes TanStack Query
concernées. Hors-ligne, les mutations sont mises en pause, persistées (IndexedDB) et rejouées au
retour ; chaque mutation porte un identifiant client (`Idempotency-Key`) pour qu'un rejeu ne double
jamais une validation. Conflit = le serveur applique dans l'ordre d'arrivée, l'activité garde tout.

Status: accepted

Considered Options:
- WebSockets : bidirectionnel inutile ici ; SSE traverse Traefik sans configuration et se reconnecte seul.
- Moteurs de sync (Zero, ElectricSQL, Replicache, CRDT) : infra et complexité disproportionnées
  pour 2 à 6 utilisateurs qui modifient rarement la même tâche au même instant.
