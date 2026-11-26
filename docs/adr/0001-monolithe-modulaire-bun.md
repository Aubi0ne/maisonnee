# Monolithe modulaire : un process Bun, un package, trois couches

Un seul process Bun sert l'API (`/api/*`), le flux temps réel (SSE) et la PWA statique ; un seul
`package.json`. Le code est découpé en couches à dépendance unidirectionnelle :
`src/domain` (pur, sans I/O, testé exhaustivement) ← `src/server` (Hono, DB, push, scheduler) et
`src/web` (React). Le client est typé par le serveur via le client RPC de Hono (`hc<AppType>`) :
zéro génération de code, zéro contrat dupliqué. Pour 2 à 6 utilisateurs sur un VPS de 8 Go, toute
distribution (micro-services, workers séparés) serait du coût sans bénéfice.

Status: accepted (découpage en couches remplacé par ADR 0012)

Considered Options:
- Next.js / TanStack Start (SSR) : le rendu serveur n'apporte rien à une PWA tailnet installée
  (pas de SEO, shell en cache) et ajoute un runtime serveur React à exploiter.
- Monorepo multi-packages (bun workspaces) : frontières plus dures mais outillage plus lourd pour les
  agents ; les frontières sont tenues par un lint d'imports (`src/domain` n'importe rien d'autre).
- tRPC : même bénéfice de typage que Hono RPC mais une couche de plus ; Hono garde des routes HTTP
  standard (curl, notifications, service worker).
