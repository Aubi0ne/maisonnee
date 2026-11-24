# Stratégie de test : domaine exhaustif, API sur vraie base, E2E sur parcours critiques

- Domaine pur : `bun test`, cas limites explicites + **tests de propriétés** (fast-check) sur les
  invariants (valider puis annuler = état initial ; cocher l'étape n coche 1..n ; une routine due
  le reste tant qu'elle n'est pas validée…).
- API : `app.request()` sur une **vraie base SQLite temporaire** migrée ; aucun mock de nos modules,
  aucun `sleep`, horloge injectée (règles « tests honnêtes » de Mentalow).
- E2E : Playwright (Chromium, viewport iPhone, authentificateur WebAuthn virtuel) sur les parcours
  critiques + captures clair/sombre qui servent à la revue de design.

Status: accepted
