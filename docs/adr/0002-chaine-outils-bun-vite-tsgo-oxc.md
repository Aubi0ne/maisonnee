# Chaîne d'outils : Bun 1.4, Vite 8, TypeScript 7 (tsgo), Oxlint + Oxfmt

Bun est runtime, gestionnaire de paquets, runner de tests et pilote SQLite natif (`bun:sqlite`) :
un seul outil rapide, déjà installé sur le VPS, et celui que supposent les workflows Archon
(`bun test`). Le front est bundlé par Vite 8 (Rolldown). Le typage est vérifié par TypeScript 7
(compilateur natif Go, ~10x plus rapide) ; lint et format par Oxlint/Oxfmt (Rust, mêmes choix que
Mentalow). Les tests E2E tournent sous Playwright (Chromium préinstallé).

Status: accepted

Consequences:
- Toute dépendance pensée pour Node (ex. `web-push`) doit être vérifiée sous Bun par un test réel.
- TypeScript 7 n'a pas encore d'API programmatique stable : aucun outil du projet ne doit en dépendre
  (Vite transpile via Oxc, le plugin TanStack Router génère sans le compilateur TS).

Considered Options:
- Node 24 + pnpm + Vitest (Mentalow) : plus éprouvé, mais deux runners et des cycles plus lents.
- Biome 2 : équivalent fonctionnel ; Oxc retenu pour l'alignement avec Vite/Rolldown et Mentalow.
