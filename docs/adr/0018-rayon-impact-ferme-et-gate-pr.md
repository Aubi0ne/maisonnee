# Rayon d'impact fermé par défaut et gate PR

Précise ADR 0017 (paragraphe sur `bun run risk`) en alignant Maisonnée sur `agent-kit v1.10.0` (ADR 0016 du kit). Tel que livré initialement, `scripts/lib/blast-radius.ts` classait `low` tout chemin non reconnu (configs, `justfile`, `harness.json`, tests existants), suivait les renommages avec `--name-only`, lisait `pr.gate` sur la branche évaluée, et alimentait un nœud `auto-merge` dans `.archon/workflows/ticket-to-pr.yaml`.

Désormais :
- `scripts/risk.mjs` (exécuté par `node scripts/risk.mjs`, consommé directement par `bun run risk`, `just risk` et `core.blastRadius`) remplace `scripts/risk.ts` et `scripts/lib/blast-radius.ts`. Il est **fermé par défaut** : seuls documentation, UI et tests *ajoutés* sont `low` ; un chemin inconnu est `medium` ; données, déploiement, dépendances/lockfiles, CI, gate (`justfile`, `harness.json`, `scripts/agent-guard.sh`, scripts de vérification et canaries), configs lint/types/build/schéma, secrets, identité (`auth`, `invitation`, `recovery`) et tests modifiés ou supprimés sont `high`.
- Les renommages sont éclatés (`--no-renames`), les changements non commités et non suivis comptent, `pr.gate` est lu sur la base, un diff vide est `high`, et une base introuvable ou égale à `HEAD` sort en code `2`.
- Le nœud `auto-merge` est retiré de `.archon/workflows/ticket-to-pr.yaml` : en `pr.gate: auto`, seul le rayon `low` ouvre la PR sans validation humaine préalable, mais le **merge reste humain**.
- `scripts/agent-guard.sh` protège aussi `harness.json`, `scripts/canaries/` et les scripts TS/MJS de garde-fous, et tourne désormais en CI (`.github/workflows/ci.yml`), avec levée possible sur fichiers protégés uniquement via le label `allow-guard-changes` (jamais pour les règles 1–2).

Status: accepted

Considered Options:
- Conserver un classifieur ouvert par défaut en complétant sa liste noire : chaque nouveau fichier de configuration ou d'outillage reste un contournement silencieux par défaut.
- Garder `auto-merge` dans le workflow Archon en le restreignant à `risk.mjs` : refusé, le merge sur `main` reste une décision humaine.
