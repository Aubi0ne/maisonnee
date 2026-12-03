# Maisonnée — Spécification produit

> Reprise de la spec Mentalow (`~/workspace/mentalow/docs/superpowers/specs/2026-10-28-mentalow-design.md`
> et décisions ultérieures), réécrite comme produit fini : même thèse, même modèle, qualité « app Apple/Google ».
> Ce document est l'entrée du grill (skills `grilling` et `domain-modeling`) ; les décisions de
> détail qui en sortent sont tracées dans `GLOSSARY.md` et `docs/adr/`.

## 1. Thèse

La charge mentale d'un foyer = **penser à faire + penser à demander**.
Maisonnée remplace les tâches *assignées* par des **domaines owned** : l'owner d'une tâche y pense,
la déclenche et la fait. L'autre n'a plus jamais à rappeler.

Preuve visée : sur 2 domaines tests (lessive, ménage/Roomba), **zéro « tu peux… ? » pendant 2 semaines**.
Mesure : baseline d'une semaine de demandes orales, puis métriques rappels / actions / délais /
demandes manuelles déclarées.

## 2. Utilisateurs

- V1 : **un foyer, 2 à 6 membres** (couple d'abord, coloc/famille ensuite), sur mobile (PWA installée
  iOS 16.4+ / Android), secondairement desktop.
- Rôles : **admin** (gère les règles, valide) et **membre** (exécute, propose). Transparence totale :
  tout le monde voit tout.
- Multi-foyers (un compte dans plusieurs foyers) : hors V1, mais le modèle de données porte un
  `householdId` partout pour ne pas fermer la porte.

## 3. Concepts (langage du domaine)

| Terme FR (UI) | Terme code | Définition |
|---|---|---|
| Foyer | `Household` | Groupe de membres qui partagent des tâches. |
| Membre | `Member` | Personne d'un foyer, avec un rôle (`admin` / `member`), un nom, un avatar, une couleur. |
| Tâche | `Task` | Unité de travail owned. Récurrente (**routine**) ou ponctuelle. |
| Routine | `Task{kind: recurring}` | Tâche qui revient selon un **rythme** et/ou un **délai max**. |
| Ponctuelle | `Task{kind: once}` | Tâche unique, avec échéance optionnelle. |
| Owner | `ownerId` | Le membre qui pense + déclenche + fait. Obligatoire (défaut = créateur), sauf ponctuelle de l'**inbox**. |
| Rythme | `Schedule` | Jours de semaine (ex. mer/dim) ou « tous les N jours ». |
| Délai max | `maxDelayDays` | Garde-fou : la routine devient due N jours après la dernière fois, quel que soit le rythme. |
| Déclenchement | `trigger` | **🤖 auto** (l'app y pense : rappel auto) ou **🧠 manuel** (quelqu'un doit y penser = charge mentale). Défaut manuel. |
| Étape | `Step` | Sous-tâche ordonnée d'une routine séquentielle, avec son owner et un délai après la précédente (défaut 60 min). |
| Cycle | `Cycle` | Une occurrence d'une routine, de la 1re étape à la validation. |
| Rappel | `Nudge` | Notification push à l'owner : auto (🤖 due, étape en retard) ou « Ça urge » (bouton). |
| Poids | `Weight` | Note 1-3 en **exécution** (temps + pénibilité) et en **pensée** (anticipation + décision). |
| Proposition | `Proposal` | Création/modification de tâche soumise à validation ; acceptée tacitement après 48 h. |
| Inbox | `Inbox` | Ponctuelles sans owner, en **pull** : chacun se sert (« Je prends »). |
| Activité | `Activity` | Journal immuable de qui a fait quoi, quand (validations, annulations, rappels, propositions). |

## 4. Règles métier (V1)

### 4.1 Échéance d'une routine
Une routine définit au moins un **rythme** ou un **délai max** (ou les deux). Elle est **due** si :
1. sans rythme (délai max seul) et jamais faite ; ou
2. le délai max est écoulé depuis la dernière validation ; ou
3. un jour prévu du rythme (à partir de sa date d'effet) est atteint ou passé sans être couvert par
   une validation (une validation anticipée couvre le prochain jour prévu).

Les « jours » sont ceux du **fuseau du foyer** (défaut `Europe/Paris`), jamais ceux du serveur.
Une ponctuelle est due à partir de son échéance (jour inclus) ; sans échéance, elle n'est jamais en retard.

### 4.2 Validation et annulation
- Valider = marquer fait par un membre (pas forcément l'owner : le « coup de main ponctuel » est
  tracé). L'activité retient qui et quand.
- **Annuler** une validation du jour (dans le fuseau du foyer ; les jours passés sont immuables)
  restaure l'état exact d'avant (y compris la validation précédente du jour). L'historique d'activité
  est conservé (l'annulation est elle-même une entrée, affichée barrée).
- Une ponctuelle validée sort des vues actives (consultable dans l'historique).

### 4.3 Routines séquentielles
- Étapes ordonnées (2 à 10 ; une routine sans étapes reste simple), chacune : libellé (1–80), owner,
  délai après la précédente (0 à 7 j, défaut 60 min ; 0 = « dans la foulée », jamais en retard).
- Cocher une étape coche aussi les précédentes oubliées. La dernière étape valide la routine.
- Décocher une étape décoche les suivantes et annule la validation de la routine si elle en découlait
  (pour une validation du jour).
- Étape **en retard** : précédente faite + délai écoulé → badge ⏰ ; une étape en retard ne bascule pas
  la routine dans « En retard ». Si la routine est 🤖, **un seul** push à l'owner de l'étape (pas d'escalade).
- Pendant un cycle en cours, la routine apparaît dans « Aujourd'hui » (filtre « Moi ») uniquement chez
  l'owner de l'étape en cours (elle reste visible de tous dans le filtre « Foyer »).
- Modifier les étapes (ajout, retrait, réordonnancement) remet le cycle à zéro.
- Modèle « lessive » proposé à la création : Corbeille → machine (0) / Étendre (+2 h) / Ranger (+1 j).

### 4.4 Rappels (nudges)
- **Rappel auto** : routine 🤖 due → push à l'owner. Pas pendant un cycle séquentiel en cours.
- **Ça urge** : n'importe quel membre peut demander un rappel sur la tâche d'un autre ; **pas de texte
  libre** (pas de reproche). Rate-limit **24 h par tâche**, partagé avec le rappel auto.
- **Heures calmes** : aucun push hors 8 h–21 h (fuseau du foyer, configurable par le foyer).
- Push uniquement à l'owner concerné ; visible du foyer en pull (activité).
- Action « Fait ✓ » directement depuis la notification (valide la tâche, ou l'étape visée).
- L'état de rappel est persisté **avant** l'envoi (pas de double push si deux ticks se chevauchent).

### 4.5 Gouvernance
- Deux couches : **gouvernance** (créer/modifier/supprimer une règle) vs **exécution** (le quotidien,
  owner final cut sur le *quand*).
- Une création ou modification de tâche faite par un membre est une **proposition** : elle doit être
  validée par un autre membre (couple) ou selon la règle du foyer (`any_other_member` par défaut ;
  `admins` possible). **48 h sans réponse = acceptée tacitement.** Refus = motif court optionnel.
- Exceptions sans validation : changer le déclenchement 🤖/🧠 de **sa** tâche, valider/annuler,
  « Je prends » dans l'inbox, éditer son profil.
- Une proposition en attente est visible de tous et n'empêche pas d'utiliser la tâche (état actuel en
  vigueur jusqu'à acceptation).

### 4.6 Équité
- Chaque tâche porte un poids **exécution** (1-3) et **pensée** (1-3), défaut 2/2.
- Charge d'un membre = somme des poids des tâches dont il est owner (étapes : au prorata de leurs owners).
- Deux jauges : **charge à penser** (tâches 🧠 : poids pensée) et **charge à faire** (poids exécution).
- **Seuil de tolérance 60 %** : au-delà, alerte douce (« X porte 64 % des tâches à penser »). Jamais de
  classement, jamais de 50/50 strict, jamais de score individuel affiché comme une note.
- Passer une tâche en 🤖 retire sa part « pensée » (c'est l'app qui y pense) : c'est le levier proposé.

### 4.7 Inbox des ponctuelles
- Une ponctuelle peut être créée **sans owner** → inbox du foyer, en pull (« Je prends » = devient owner,
  sans validation).
- **Assigné par défaut optionnel** pour les ponctuelles récurrentes-aléatoires par capacité
  (ex. araignées / hauteur → lui) : la ponctuelle est créée directement à ce membre.

## 5. Écrans (mobile d'abord)

Navigation : **barre d'onglets** (4) + **avatar** en haut à droite pour le profil.

1. **Aujourd'hui** (défaut) — filtre **Moi** par défaut / **Foyer** au choix. Sections :
   En retard · À faire · Fait aujourd'hui (repliable) · Demain. Chaque ligne : icône, titre, raison
   lisible (« prévue mercredi », « 4 j sans — délai max 3 j », « étape Étendre à toi depuis 2 h »),
   tag 🤖/🧠, progression des étapes. Valider d'un tap (case ou **swipe**), annulation par toast.
   État vide calme et positif.
2. **Tâches** — toutes les tâches du foyer, groupées par owner (ou par statut), recherche,
   inbox des ponctuelles en tête, propositions en attente. Fiche tâche en **sheet** : détails,
   historique, actions (Ça urge, Modifier, Supprimer).
3. **Agenda** — **mois / semaine / jour** façon Google Calendar, occurrences projetées des routines
   (rythme) + échéances des ponctuelles + historique réalisé ; filtre par membre (couleurs membres).
4. **Foyer** — membres (avatar, rôle, nb tâches, en retard), jauges d'équité pensée/exécution avec
   seuil 60 %, propositions à valider, invitations, réglages du foyer (fuseau, heures calmes,
   règle de validation).
5. **Profil** (avatar) — nom, avatar, couleur, notifications (activer/tester), passkeys/appareils,
   thème (auto/clair/sombre), déconnexion.
6. **Création / édition de tâche** — sheet plein écran, formulaire progressif : titre + icône
   (emoji picker), type (routine/ponctuelle), owner (ou inbox), rythme (jours / tous les N jours),
   délai max, déclenchement 🤖/🧠, étapes (éditeur réordonnable), poids, notes.
7. **Onboarding** — créer un foyer (nom, fuseau) + son passkey ; rejoindre par **lien d'invitation**
   (expire 7 j, usage unique) ; installation PWA guidée (iOS : « Partager → Sur l'écran d'accueil »)
   puis activation des notifications.

## 6. Exigences non fonctionnelles

- **Accès** : tailnet-only (Traefik `tailscale-only`), HTTPS `maisonnee.fabertools.app`. Pas
  d'ouverture publique sans revue sécurité.
- **Authentification** : passkeys (WebAuthn), sans mot de passe ; invitation par lien ; récupération
  d'accès par lien généré par un admin du foyer. Sessions longues (30 j glissants), cookie httpOnly.
- **Temps réel** : les changements d'un membre apparaissent chez les autres en < 2 s (SSE).
- **Hors-ligne** : app shell + dernières données lisibles hors connexion ; validations faites
  hors-ligne rejouées au retour (file d'attente), conflits résolus côté serveur (dernier écrit gagne,
  activité conservée).
- **Performance** (mobile milieu de gamme, 4G) : LCP < 1,5 s, INP < 100 ms, JS initial < 150 ko gzip.
- **Accessibilité** : WCAG 2.2 AA, cibles ≥ 44 px, `prefers-reduced-motion`, VoiceOver/TalkBack.
- **Langue** : interface en français ; dates/nombres via `Intl` ; textes centralisés (i18n possible).
- **Données** : SQLite fichier dans `~/data/maisonnee`, sauvegardé quotidiennement (backup VPS) ;
  migrations versionnées ; aucune donnée réelle sur un environnement `preview-*`.
- **Observabilité** : logs structurés JSON, `/api/health` (DB + scheduler), monitor Uptime Kuma.

## 7. Hors périmètre V1 (phase 2+)

Calendrier de vie partagé (événements → suspendre / proposer un swap), rappels partagés, repas/courses,
finances, sorties chien, import Google Calendar, couplage opportuniste des trajets, multi-foyers,
capteurs/géolocalisation, application native (Capacitor/Expo seulement si la PWA iOS échoue).
