# Modules profonds par domaine, entrées publiques, frontières vérifiées par une machine

Le code n'est plus découpé en couches (`src/domain` | `src/server` | `src/web`, ADR 0001) mais en
**modules par domaine** sous `src/modules/<nom>/` (foyer, membres, auth, tâches, activité, rappels…).
Chaque module expose au plus trois entrées à sa racine et cache tout le reste :

- `index.ts` : TS pur partagé serveur + web (types, IDs brandés, schémas Zod des entrées, règles de la
  spec §4) ; ni I/O, ni Hono, Drizzle ou React ; l'instant courant est reçu en paramètre ;
- `server.ts` : routes Hono (fabrique qui reçoit ses dépendances) et logique serveur ;
- `web.ts(x)` : hooks TanStack Query et écrans ;
- `lib/` (pur), `lib/server/`, `lib/web/` et `tests/` : privés.

`src/server/` (main.ts, app.ts qui compose les routes des modules) et `src/web/` (main.tsx, routes
TanStack minces, design system `components/ui/`, `lib/` : client RPC, i18n, thème) ne sont plus que
les programmes d'entrée et leur plateforme. Ces règles sont vérifiées par dependency-cruiser
(`.dependency-cruiser.cjs`, `bun run seams`) au pre-commit et dans `check` ; une décision qui
devrait être une règle et ne l'est pas n'existe pas pour un agent.

Pourquoi : une tranche verticale (un ticket) touche un seul dossier au lieu de trois ; les agents
trouvent tout au même endroit ; un module ne peut pas dépendre des détails d'un autre ; un test qui
passe par les entrées survit aux refactorings. Le repo est presque vide : changer maintenant ne coûte
qu'un déplacement de fichiers, plus tard ce serait une réécriture.

Status: accepted

Considered Options:
- Garder les trois couches + un lint d'imports sur `src/domain` (ADR 0001) : chaque fonctionnalité
  s'étale sur `domain/`, `server/`, `web/features/` et rien n'empêche d'importer les détails d'un
  autre contexte.
- Un package par module (bun workspaces) : frontières dures, mais un `package.json` par module et un
  outillage plus lourd pour un monolithe de 2 à 6 utilisateurs ; les règles de seam suffisent.

Consequences:
- Remplace le découpage en couches de l'ADR 0001 (un process, un package, Hono RPC restent valables).
- Les tickets déjà écrits qui citent `src/domain/…` ou `src/web/features/…` s'appliquent dans
  `src/modules/<contexte>/` (index.ts / lib/, web.tsx / lib/web/).
- Le stockage est un module à part (ADR 0013) ; les captures et la revue de design couvrent aussi
  `src/modules/*/web.tsx` et `lib/web/`.
