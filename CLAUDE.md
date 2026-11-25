# Maisonnée

PWA de gestion des tâches du foyer centrée sur la charge mentale. Spec : `docs/product/spec.md`.
Langage du domaine : `GLOSSARY.md` (UI en français, code en anglais). Décisions : `docs/adr/`.
Design : `docs/design/DESIGN.md` + tokens `docs/design/tokens.css` + maquettes `docs/design/mockups/*.png`.

## Stack (cf. ADR 0001-0010 — ne pas en changer sans nouvel ADR)
Bun 1.4 (runtime, paquets, tests, `bun:sqlite`) · Hono 4 + Zod 4 · Drizzle ORM 0.45 + drizzle-kit ·
React 19 + React Compiler · TanStack Router + Query · Tailwind CSS 4 + shadcn/ui (Base UI) · Motion ·
vite-plugin-pwa + web-push · Temporal (`temporal-polyfill`) · TypeScript 7 (`tsc` natif) ·
Oxlint + Oxfmt · Playwright.

## Architecture
- `src/domain/` : logique métier **pure** (aucun import de `server`/`web`, aucune I/O, horloge en
  paramètre). C'est là que vivent les règles de la spec §4 ; tests exhaustifs + propriétés (fast-check).
- `src/server/` : Hono (`app.ts` exporte `AppType`), routes par contexte, DB Drizzle (`db/schema.ts`,
  migrations `drizzle/`), auth passkeys, SSE, push, scheduler.
- `src/web/` : React. `routes/` (TanStack Router, fichiers), `components/ui/` (design system),
  `features/<contexte>/` (écrans + hooks), `lib/api.ts` (client `hc<AppType>`).
- Montants/durées en entiers ; instants en ISO UTC ; jours calendaires dans le fuseau du foyer (Temporal).

## Commandes
- `bun install` · `bun run dev` (API + Vite) · `bun run build`
- `bun run check` = lint + format:check + typecheck + tests unitaires (ce que la CI exige)
- `bun test` (domaine + API, vraie SQLite temporaire) · `bun run e2e` (Playwright, `--trace off`)
- `bun run db:generate` (migration depuis le schéma) — ne jamais éditer une migration déjà mergée.

## Règles
- Tests honnêtes : pas de mock de nos modules ni de la DB, pas de `sleep`, horloge injectée.
- UI : respecter DESIGN.md (tokens, composants `components/ui`, états vide/chargement/erreur,
  clair + sombre, a11y AA). Toute nouvelle UI = captures Playwright clair/sombre jointes à la MR.
- Textes UI en français, centralisés dans `src/web/lib/i18n/fr.ts`.
- Pas de secret dans le repo ; config par variables d'environnement (`.env.example` à jour).
- Commits Conventional Commits ; la MR référence le ticket (`Closes #N`).

## Contrat avec les workflows Archon (`.archon/`)
Le pack (copié d'archon-poc, adapté) attend ces scripts `package.json` :
- `check` : lint + format:check + typecheck + tests unitaires — lancé par `.archon/scripts/checks.sh`
  à chaque tour de review, avant la MR et dans `pr-feedback`.
- `shots` : captures Playwright des écrans principaux (iPhone 15, clair + sombre, base de démo seedée
  et temporaire) écrites dans `$SHOTS_DIR` (`<écran>-<thème>.png`) — utilisées par la revue de design
  (`docs/agents/design-review.md`) et publiées dans la MR.
- `e2e` : parcours critiques Playwright (`--trace off`).

## Agent skills
- Tracker : `docs/agents/issue-tracker.md` ; labels de triage : `docs/agents/triage-labels.md`.
- Releases : `docs/agents/releases.md` (Conventional Commits → git-cliff → SemVer ; squash merge only).
- Langage du domaine : `GLOSSARY.md` ; décisions : `docs/adr/` (contexte unique).
- Skills vendorisés dans `.claude/skills/` (mattpocock/skills@d653911 : implement, tdd, codebase-design,
  code-review, pr, grilling, domain-modeling).
