# Garde-fous mécaniques : une commande `check`, un pre-commit qui corrige, des canaries

Ce qui peut être vérifié par une machine l'est, à trois endroits qui lancent les mêmes outils :

- `bun run check` (`scripts/check.ts`) est la seule définition de « c'est vert » : lint, format,
  types, seams, ADR append-only et tests, en parallèle, identique en local, dans les workflows
  Archon (`.archon/scripts/checks.sh`) et en CI. Il n'affiche que les étapes en échec et finit par
  `RESULT: PASS` ou `RESULT: FAIL (<étapes>)` ; un budget de temps par étape avertit sans bloquer.
- Le pre-commit (`.githooks/pre-commit` → `scripts/pre-commit.ts`, activé par `bun install`) refuse
  les fichiers partiellement indexés, lance `oxlint --fix` et `oxfmt` sur les fichiers indexés et
  les ré-indexe, puis vérifie lint restant, types, seams et ADR. Il n'affiche que ce qui reste à
  corriger à la main : l'auteur (humain ou agent) ne lance jamais fix ni format lui-même.
- Les canaries (`scripts/canaries/`) écrivent du code volontairement fautif avec les vraies
  configurations et vérifient que chaque règle de seam, de lint et d'ADR le refuse encore ; un
  arbre correct sert de témoin.

Les ADR sont append-only : seule la ligne `Status:` d'une ADR mergée peut changer ; une décision
qui change s'écrit dans une nouvelle ADR. Assouplir une règle pour passer au vert exige un commit
dédié et une entrée dans `docs/lint-opt-outs.md`.

Status: accepted

Considered Options:
- lefthook (Cookout) : même résultat, mais un binaire de plus, et ses hooks échouent dans les
  worktrees Archon des branches qui n'ont pas encore sa configuration. Avec `core.hooksPath =
  .githooks` (chemin relatif à chaque worktree), une branche sans `.githooks/` n'a simplement pas
  de hook.
- Lint au maximum (toutes les catégories oxlint) avec baseline « ratchet » : coûte des heures
  d'opt-outs pour un repo neuf ; on active correctness, suspicious et perf, plus des règles qui
  encodent une décision (pas de `Date`, horloge et environnement à un seul propriétaire, pas de
  `any`, de `!` ni d'export par défaut, tests plats). On montera au fil des décisions.
- knip (code mort) : remis à plus tard, un squelette exporte surtout ce que les tickets suivants
  utiliseront.
