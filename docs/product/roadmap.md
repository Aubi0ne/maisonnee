# Roadmap V1 — vagues de livraison

Chaque vague passe par un grill interactif (skills `grilling` et `domain-modeling`), puis un
découpage en tickets verticaux (`to-tickets`) et une livraison ticket par ticket via le workflow T3
`ticket-to-pr` (limite WIP). La vague N+1 est grillée pendant que les agents livrent la vague N.

| Vague | Contenu (spec) | Démontrable à la fin |
|---|---|---|
| **1. Fondations** | Squelette (Bun/Hono/Vite/React/Drizzle/CI/Docker), design system de base (§DESIGN 3 : shell, onglets, grand titre, listes groupées, sheet, toast, champs), foyer + membres + passkeys + invitations (§6, ADR 0004), profil | Créer un foyer sur iPhone, inviter un 2e membre, naviguer entre 4 onglets vides soignés, clair/sombre |
| **2. Cœur** | Tâches (routines + ponctuelles, rythme, délai max, 🤖/🧠, poids), Aujourd'hui (Moi/Foyer, sections, raisons, valider/annuler, swipe), Tâches (liste, recherche, fiche en sheet, création/édition), activité, étapes séquentielles (§4.1-4.3) | Le quotidien du foyer tourne dans l'app |
| **3. Rappels & foyer** | Web Push (abonnement, test), scheduler (rappels auto, étapes en retard, heures calmes), « Ça urge », action « Fait ✓ », écran Foyer (équité 60 %, leviers), propositions 48 h, inbox des ponctuelles (§4.4-4.7) | Zéro « tu peux… ? » : l'app pense à la place du foyer |
| **4. Agenda, temps réel, hors-ligne, mise en prod** | Agenda mois/semaine/jour, SSE, file hors-ligne idempotente, déploiement tailnet + backup + monitoring, release v1.0.0 | Deux téléphones synchronisés, app en production sur `maisonnee.fabertools.app` |
