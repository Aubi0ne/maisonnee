# Standards de code

Tout ce qui peut être mécanique est un check (`bun run check`, ADR 0014). Ce fichier ne garde que
la forme attendue et les jugements qu'aucun outil ne vérifie.

## Anatomie d'un module (`src/modules/<nom>/`, ADR 0012)

| Fichier | Contenu | Qui peut l'importer |
|---|---|---|
| `index.ts` | TS pur : types (readonly), IDs brandés, schémas Zod des entrées, règles métier (instant en paramètre) | tout le monde |
| `server.ts` | `xxxRoutes(deps)` (Hono) et logique serveur ; bloc JSDoc qui résume le module | `src/server/`, le côté serveur des autres modules, tests, `scripts/` |
| `web.ts(x)` | hooks TanStack Query, écrans montés par `src/web/routes/` | `src/web/`, le côté web des autres modules |
| `lib/` | implémentation pure de `index.ts` | privé |
| `lib/server/`, `lib/web/` | implémentation côté serveur / navigateur | privé |
| `tests/` | tests du module, par ses entrées uniquement | privé |

- Commencer par `index.ts` (TDD sur les règles, tests de propriétés fast-check), puis la section de
  stockage (`src/modules/storage/lib/server/sections/`, ADR 0013), puis `server.ts`, puis `web.tsx`.
- Une entrée expose peu et cache beaucoup (module profond) ; une entrée qui ne fait que ré-exporter
  un autre module est un signe que le seam est au mauvais endroit.
- Un module n'importe d'un autre que ses entrées. Besoin d'un détail interne ? Il manque une
  opération à l'interface de l'autre module.
- `src/server/app.ts` compose les routes des modules ; `src/web/routes/*.tsx` reste mince (il monte
  un écran exporté par `web.tsx`).

## Un seul propriétaire

| Préoccupation | Seul endroit autorisé | Vérifié par |
|---|---|---|
| Lire l'environnement (`process.env`) | `src/server/main.ts` (→ `config.ts`), `scripts/`, `e2e/`, `*.config.ts` | oxlint `node/no-process-env` |
| Lire l'heure (`Temporal.Now`) ; `Date` interdit partout | `src/modules/clock` | oxlint `no-restricted-properties`, `no-restricted-globals` |
| SQL (`bun:sqlite`, `drizzle-orm`) | `src/modules/storage` | seam `sqlite-only-in-storage` |
| Client RPC (`hono/client`) | `src/web/lib/api.ts` | seam `rpc-client-only-in-api` |
| Base UI, Motion | `src/web/components/ui/` | seam `ui-libs-only-in-design-system` |
| Textes de l'UI | `src/web/lib/i18n/fr.ts` | revue |
| Fabriques de test | `src/testing/`, importé seulement depuis `tests/` | seam `testing-only-from-tests` |

Ajouter une lib qui mérite un propriétaire = une règle de seam dans `.dependency-cruiser.cjs` + son
canary dans `scripts/canaries/`.

## Tests (ADR 0009)

- Test d'abord. Un test est nommé par le comportement (« valider une routine la rend non due
  jusqu'au prochain jour du rythme »), pas par la fonction.
- Par l'interface : règles via `index.ts`, API via `createTestApp()` et `app.request()`, UI via
  Playwright. Jamais par `lib/`, jamais de mock de nos modules ni de la base, jamais de SQL.
- Tests plats : pas de `describe`, pas de hooks ; chaque test crée son contexte
  (`createTestApp()` se nettoie seul en fin de test).
- Le temps est injecté (`createTestApp({ now })`) ; un test attend un état visible, jamais une durée.

## Jugements

- Les commentaires disent pourquoi, pas quoi ; une décision qui dépasse le fichier va dans un ADR.
- Erreurs d'API : un code `snake_case` stable (`not_found`, `invitation_expired`) + un statut HTTP ;
  le texte affiché vient de `fr.ts`.
- Ne pas assouplir une règle pour passer au vert : commit dédié + entrée dans
  [`lint-opt-outs.md`](lint-opt-outs.md).
