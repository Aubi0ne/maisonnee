# Contrat attendu par le Home Repo (workflows), les hooks et la CI. Fichier protégé par le guard.
# Délègue à la stack Bun de Maisonnée (`scripts/check.ts`, Playwright e2e + shots).

set shell := ["bash", "-euo", "pipefail", "-c"]

default:
    @just --list

# Une fois après le clone : active les hooks versionnés (.githooks/pre-commit).
setup:
    git config core.hooksPath .githooks

# Installation verrouillée des dépendances (CI et worktrees créés par ticket-to-pr).
ci-setup:
    bun install --frozen-lockfile

# Garde-fous transverses : diff vs base (AGENT_GUARD_BASE, défaut main). Ne jamais contourner.
guard:
    @./scripts/agent-guard.sh

# Exigé avant tout commit agentique. Affiche « RESULT: PASS » ou « RESULT: FAIL (<étape>) ».
check:
    @bun run check

# Cartes de feature : chaque capacité visible a ses preuves exécutables (docs/features/).
features:
    @bun run features

# Blast radius depuis <base> (défaut : AGENT_GUARD_BASE, sinon origin/HEAD, sinon main) : high / medium / low.
risk base="":
    @node scripts/risk.mjs {{ quote(base) }}

# Agrège les findings des runs T3 et propose les motifs récurrents.
guardrail-mine out="":
    @if [ -n "{{ out }}" ]; then bun run guardrail:mine --out "{{ out }}"; else bun run guardrail:mine; fi

# Retour rapide pendant le travail : lint/format sur fichiers modifiés + types + tests unitaires.
check-changed:
    #!/usr/bin/env bash
    set -euo pipefail
    base="${AGENT_GUARD_BASE:-main}"
    git rev-parse --verify --quiet "origin/$base" >/dev/null 2>&1 && ref="origin/$base" || ref="$base"
    files=$(git diff --name-only --diff-filter=ACMR "$ref" -- '*.ts' '*.tsx' || true)
    if [ -n "$files" ]; then
      ./node_modules/.bin/oxlint --deny-warnings $files
      ./node_modules/.bin/oxfmt --check $files
    fi
    bun run typecheck
    bun test --parallel

# Suite complète, exigée par la CI.
test:
    @bun run check && bun run e2e

# Preuve comportementale : build + e2e Playwright + captures claires/sombres dans VERIFY_ARTIFACTS_DIR.
verify:
    #!/usr/bin/env bash
    set -euo pipefail
    dir="${VERIFY_ARTIFACTS_DIR:-/tmp/verify}"
    mkdir -p "$dir"
    bun run e2e 2>&1 | tee "$dir/e2e.log"
    # `e2e` vient de builder : les captures réutilisent ce dist/ au lieu de le refaire.
    SHOTS_DIR="$dir" bun scripts/shots.ts 2>&1 | tee "$dir/shots.log"

# Captures seules (revue de design) ; `just verify` y ajoute les e2e.
shots:
    #!/usr/bin/env bash
    set -euo pipefail
    dir="${SHOTS_DIR:-/tmp/shots}"
    mkdir -p "$dir"
    SHOTS_DIR="$dir" bun run shots
