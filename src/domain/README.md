# Domaine

Logique métier **pure** (règles de la spec §4) : aucune I/O, aucun import de `src/server`, `src/web`,
`bun:*`, `node:*`, `hono`, `drizzle-orm` ni `react` (vérifié par `bun run lint`, cf. `.oxlintrc.json`).
L'instant courant est toujours reçu en paramètre (ADR 0008).
