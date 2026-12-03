# Maisonnée

PWA de gestion des tâches du foyer centrée sur la charge mentale. Pour tout agent (Claude Code, Codex,
OpenCode…) ; `CLAUDE.md` ne fait que l'importer.

## Où trouver quoi
- Produit : `docs/product/spec.md`, vagues : `docs/product/roadmap.md`.
- Langage du domaine : `GLOSSARY.md` (UI en français, code en anglais ; ne jamais employer un terme _Avoid_).
- Décisions : `docs/adr/` (append-only). Stack figée par les ADR 0001-0011 : ne pas en changer sans
  nouvel ADR.
- Contrat d'architecture pour les agents : `docs/architecture-contract.md` (règles, mécanisation,
  dette assumée). Cartes de preuve par écran : `docs/features/` (`bun run features`).
- Forme du code, propriétaires, tests : `docs/coding-standards.md`. Exceptions de lint :
  `docs/lint-opt-outs.md`.
- Design : `docs/design/DESIGN.md`, tokens `docs/design/tokens.css`, maquettes `docs/design/mockups/`.

## Architecture (ADR 0012, 0013)
- Un module par domaine : `src/modules/<nom>/` avec `index.ts` (pur), `server.ts`, `web.tsx` ;
  `lib/` et `tests/` sont privés. Pas de `src/domain/` ni de `src/web/features/`.
- SQL uniquement dans `src/modules/storage` (sections métier) ; l'heure uniquement par une `Clock`
  injectée (`src/modules/clock`) ; `Date` interdit.
- `src/server/` = `main.ts` + `app.ts` (compose les routes) ; `src/web/` = `main.tsx`, `routes/`
  minces, design system `components/ui/`, `lib/` (api, i18n `fr.ts`, thème).
- Instants en ISO UTC ; jours calendaires dans le fuseau du foyer (Temporal) ; montants et durées en
  entiers.

## Commandes
- `just ci-setup` / `bun install` (active aussi le pre-commit) · `bun run dev` · `bun run build`.
- `just check` (`bun run check`) : lint, format, types, seams, ADR, tests ; dernière ligne `RESULT: PASS|FAIL (…)`.
- `just check-changed` : retour rapide sur les fichiers modifiés · `just guard` : garde-fous transverses vs `main`.
- `just verify` (skill `/verify`) : `bun run e2e` + captures `bun run shots` dans `$VERIFY_ARTIFACTS_DIR`.
- `bun test <chemin>` · `bun run seams` (frontières) · `bun run e2e` · `bun run shots` · `bun run db:generate` (ne jamais éditer une migration mergée).

## Règles
- Test d'abord, par l'interface publique ; pas de mock de nos modules ni de la base, pas de `sleep`,
  pas de `describe` ni de hooks (`createTestApp()` de `src/testing`).
- Commiter directement : le pre-commit corrige lint et format et n'affiche que le reste. Ne jamais
  lancer `bun run format` ou `oxlint --fix` à la main, ni `git commit --no-verify`, ni assouplir une
  règle pour passer au vert.
- UI : DESIGN.md (tokens, `components/ui`, états vide/chargement/erreur, clair + sombre, a11y AA) ;
  textes dans `src/web/lib/i18n/fr.ts` ; tout nouvel écran va dans `e2e/screens.ts`.
- Pas de secret dans le repo ; config par variables d'environnement (`.env.example` à jour).
- Skills : une seule source, le home (`~/.claude/skills` → agent-kit) ; ne jamais vendoriser un
  skill dans `.claude/skills/`.
- PR : lancer `just risk main` et reporter le verdict dans `## Risque` en tête du corps ; un rayon
  élevé ne s'auto-merge jamais (données, déploiement, dépendances, CI, gate, auth = porte à sens
  unique).
- Conventional Commits ; la MR référence le ticket (`Closes #N`) ; squash merge.

## Contrat avec les workflows Archon (`.archon/`)
- `check` : lancé par `.archon/scripts/checks.sh` à chaque tour de review, avant la MR et dans
  `pr-feedback`.
- `shots` : captures Playwright (iPhone 15, clair + sombre, base de démo seedée temporaire) dans
  `$SHOTS_DIR/<écran>-<thème>.png`, pour la revue de design (`docs/agents/design-review.md`).
- `e2e` : parcours critiques Playwright (`--trace off`).
- Tracker `docs/agents/issue-tracker.md`, labels `docs/agents/triage-labels.md`, releases
  `docs/agents/releases.md`. Skills fournis par le home (symlinks `~/.claude/skills` → agent-kit) ;
  aucun skill vendorisé dans le repo.
