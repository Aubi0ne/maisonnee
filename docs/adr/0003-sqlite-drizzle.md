# Données : SQLite (WAL) via bun:sqlite + Drizzle ORM, migrations SQL versionnées

Un fichier `~/data/maisonnee/maisonnee.db` (WAL, `foreign_keys=ON`, `busy_timeout`) : pas de
conteneur de base à exploiter, sauvegarde par `VACUUM INTO` dans le backup quotidien du VPS, lecture
via le `sqlite-mcp` existant. Drizzle 0.45 (stable ; la 1.0 est encore en RC) donne un schéma typé
unique et des migrations SQL générées par `drizzle-kit`, commitées et appliquées au démarrage.
Les instants sont stockés en ISO-8601 UTC, les dates calendaires (échéances) en `YYYY-MM-DD`.
Chaque table métier porte `household_id` (multi-foyers possible sans migration de fond).

Status: accepted

Considered Options:
- Postgres dédié : un conteneur, un dump et une procédure DR de plus pour 2 à 6 utilisateurs.
- SQL à la main (comme Mentalow) : les migrations « ALTER si absent » de Mentalow sont exactement ce
  qu'on veut éviter ; Drizzle garde le SQL lisible.
