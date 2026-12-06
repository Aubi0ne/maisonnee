# Règles désactivées (lint, seams)

Une règle n'est coupée que si elle contredit une décision du projet ; chaque coupure a son entrée
ici, dans le même commit que le changement de configuration (ADR 0014).

| Règle | Portée | Pourquoi |
|---|---|---|
| `no-await-in-loop` (oxlint, catégorie perf) | tout le repo | L'ordre séquentiel est voulu là où on boucle (seeders dans l'ordre, nettoyage en ordre inverse) ; pour 2 à 6 utilisateurs, paralléliser n'apporte rien. |
| `no-restricted-properties` (`Temporal.Now`) | `src/modules/clock/` | C'est le propriétaire de l'heure réelle. |
| `node/no-process-env` | `src/server/main.ts`, `scripts/`, `e2e/`, `*.config.ts` | Propriétaires de l'environnement (le serveur le valide dans `config.ts`). |
| `import/no-default-export` | `*.config.ts` | Vite, Playwright et drizzle-kit exigent un export par défaut. |
| `jsx-a11y/prefer-tag-over-role` | tout le repo | Deux causes : les primitives Base UI posent des rôles sur des éléments composés (`Button role="link"`, `BaseAvatar.Root role="img"`) que la règle remplacerait par un tag natif qui n'existe pas ; les patterns WAI-ARIA sur HTML natif (`<button role="radio">`, `<div role="status">`, `<div role="group">`, `<span role="img">`) ont besoin du rôle explicite. Les autres règles `jsx-a11y` restent actives (`alt-text` a son canary). |

## Règles ajoutées

| Règle | Portée | Pourquoi |
|---|---|---|
| `no-restricted-properties` (`z.custom`) | tout le repo | Un `z.custom` est une assertion de type, pas un schéma : décrire l'entrée par un schéma Zod explicite (STD-011 ; rétro du 2026-11-30, P1). |

## Config (hors règles)

| Changement | Pourquoi |
|---|---|
| `.oxfmtrc.json` : `ignorePatterns` `.archon/**` retiré | Le dossier `.archon/` est supprimé (ADR 0019) ; ce n'est pas un assouplissement de règle. |
