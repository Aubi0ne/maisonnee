---
name: verify
description: Prouve qu'un changement sur Maisonnée marche en conditions réelles — build l'app, joue les parcours Playwright E2E contre le vrai serveur et produit les captures claires/sombres dans VERIFY_ARTIFACTS_DIR. Utiliser après `just guard && just check`, avant toute review ou PR, et quand un workflow demande /verify.
---

# /verify — preuve comportementale (Maisonnée)

Les tests prouvent le code ; ce skill prouve le **comportement**. Un résultat sans artefact
vérifiable est un échec.

## Entrées
- Le ticket (critères d'acceptation `AC-n` + section « Preuve /verify attendue »).
- `VERIFY_ARTIFACTS_DIR` : dossier des preuves, **hors du dépôt** (défaut `/tmp/verify`).
  N'écris rien dans le worktree : un arbre sale fait échouer le workflow.

## 1. Démarrer et jouer le scénario réel
Exécuter `VERIFY_ARTIFACTS_DIR="$VERIFY_ARTIFACTS_DIR" just verify` :
- `bun run e2e` build l'application (`vite build` + serveur Bun), démarre le vrai serveur via
  `scripts/with-server.ts` sur une base SQLite temporaire, joue les parcours Playwright (`e2e/*.spec.ts`),
  et arrête le serveur proprement.
- `SHOTS_DIR="$VERIFY_ARTIFACTS_DIR" bun run shots` capture chaque écran déclaré dans `e2e/screens.ts`
  en mode clair et sombre sur une base de démo seedée.
- Si le ticket introduit un parcours ou critère non encore couvert par `e2e/`, le jouer aussi par
  l'interface publique (HTTP ou navigateur) et journaliser la sortie dans `$VERIFY_ARTIFACTS_DIR/scenario.log`.

## 2. Preuve attendue
- `$VERIFY_ARTIFACTS_DIR/e2e.log` : sortie complète Playwright (`passed`, 0 échec).
- `$VERIFY_ARTIFACTS_DIR/shots.log` et captures `$VERIFY_ARTIFACTS_DIR/<écran>-<thème>.png`.
- `$VERIFY_ARTIFACTS_DIR/scenario.log` si un contrôle supplémentaire spécifique au ticket a été joué.

## 3. Critères d'échec (n'importe lequel suffit)
- Le build ou le serveur échoue à démarrer.
- Un test Playwright échoue ou un critère `AC-n` n'est pas observé.
- Erreur non gérée ou stack trace serveur/console pendant le scénario.
- Un artefact attendu manque ou est vide.

## 4. Rendre compte
Rendre `{ passed: boolean, proofSummary: string, artifacts: string[] }` — `proofSummary` cite ce qui
a été observé (commandes, codes, captures produites) ; `artifacts` = chemins absolus existants.
