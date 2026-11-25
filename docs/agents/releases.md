# Versions, changelog, notes de version et digest

Normes : [Conventional Commits 1.0](https://www.conventionalcommits.org/fr/v1.0.0/) →
[SemVer 2.0](https://semver.org/lang/fr/) → [Keep a Changelog 1.1](https://keepachangelog.com/fr/1.1.0/).

Deux sources, deux publics :

| | Technique (`CHANGELOG.md`) | Fonctionnel (`docs/releases/vX.Y.Z.md`) |
|---|---|---|
| Source | commits sur `main` (= titres de MR squashées) | tickets livrés (`## Impact utilisateur`) |
| Produit par | [git-cliff](https://git-cliff.org) (`cliff.toml`, déterministe, sans LLM) | un agent, **validé par un humain** (workflow `release`) |
| Public | développeurs | utilisateurs, management |

## 1. Titres de MR = Conventional Commits

Le repo est en **squash merge uniquement**, et le titre de la MR devient le commit sur `main`.
L'Action `PR title` ([amannn/action-semantic-pull-request](https://github.com/amannn/action-semantic-pull-request))
bloque les titres non conformes. `ticket-to-pr` produit un titre conforme
(avec un repli `feat:`/`fix:` construit depuis le ticket).

| Titre | Section Keep a Changelog | SemVer |
|---|---|---|
| `feat(scope): …` | Added | MINOR |
| `fix(scope): …` | Fixed | PATCH |
| `perf: …`, `revert: …` | Changed | PATCH |
| `…(security): …` | Security | selon le type |
| `…: deprecate …` / `déprécie …` | Deprecated | selon le type |
| `…: remove/drop/supprime/retire …` | Removed | selon le type |
| `type!: …` ou `BREAKING CHANGE:` dans le corps | + **BREAKING** | MAJOR (MINOR tant qu'on est en 0.y.z, SemVer §4) |
| `refactor`, `docs`, `test`, `ci`, `build`, `style`, `chore` | — (absent) | aucune release |

## 2. Tickets : `## Impact utilisateur`

Il s'agit d'**une phrase métier**, reprise dans les notes de version et dans le digest, ou de
« Aucun (technique) ». `new-ticket` et `new-feature` l'écrivent. Pour les humains, le modèle
d'issue `.github/ISSUE_TEMPLATE/ticket.yml` la rend obligatoire.

## 3. Publier une version

```bash
ARCHON_HOME=~/data/archon archon workflow run release --branch release/next
```

1. `git cliff --bumped-version` calcule la version suivante depuis le dernier tag `vX.Y.Z`. S'il n'y a que du
   `refactor`/`docs`/`chore`…, rien n'est publié.
2. L'agent rédige les notes fonctionnelles depuis les tickets liés. **Tu approuves ou tu corriges.**
3. Le bot ouvre la MR `chore(release): vX.Y.Z` avec `CHANGELOG.md` (`git cliff --tag vX.Y.Z -o CHANGELOG.md`),
   `docs/releases/vX.Y.Z.md` et `package.json` (`npm pkg set version=…`).
4. **Tu merges** : l'Action `release.yml` pose le tag `vX.Y.Z` et publie la GitHub Release
   (notes fonctionnelles + changelog technique via `orhun/git-cliff-action`).

Pour voir ce qui partirait maintenant : `bunx git-cliff --unreleased` et `bunx git-cliff --bumped-version`
(git-cliff est une devDependency épinglée : `bun install`).

## 4. Digest (fait / en cours / prévu / bloqué)

Le workflow `weekly-digest` (argument optionnel : nombre de jours, 7 par défaut) est lancé chaque
lundi par `archon-digest.timer`. Les faits bruts viennent de `gh` (tickets, MR et labels du tracker)
et de git-cliff (prochaine version, changelog non publié). Un agent rédige deux
versions : **hiérarchie** (métier, décisions attendues) et **moi** (MR à reviewer, blocages,
métriques). Le résultat est publié en issue `digest`, fermée aussitôt.
`DIGEST_DRY_RUN=1` affiche le digest sans le publier.
