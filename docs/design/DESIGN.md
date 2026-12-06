# Maisonnée — Design system

Référence obligatoire pour tout ticket qui touche l'interface. Les maquettes de référence sont dans
`docs/design/mockups/` (HTML statique + captures PNG clair/sombre) ; les tokens sont dans
`docs/design/tokens.css` (repris tels quels par `src/web/styles/tokens.css`).

## 1. Principes

1. **Calme avant tout.** L'app existe pour *retirer* de la charge mentale : pas de rouge criard, pas de
   compteurs anxiogènes, pas de classement. Le retard est signalé, jamais reproché.
2. **Natif, pas « web ».** Comportements et densité des apps iOS/Android : grandes en-têtes, listes
   groupées en encart, sheets qui glissent, barre d'onglets translucide, retours haptiques et
   animations à ressort. Police système (SF Pro sur iOS, Roboto sur Android).
3. **Une action évidente par écran.** Aujourd'hui = cocher. Tâches = trouver/créer. Agenda = voir.
   Foyer = équilibrer. Tout le reste est à un tap, dans une sheet.
4. **Le pouce d'abord.** Actions principales dans la moitié basse ; cibles ≥ 44 × 44 px ; swipe pour
   valider ; rien d'important collé en haut à gauche.
5. **Chaque état est conçu.** Vide, chargement (squelettes, jamais de spinner plein écran), erreur
   (message + réessayer), hors-ligne (bandeau discret, actions en file), succès (animation + toast
   avec « Annuler »).

## 2. Fondations

### Typographie (échelle « Dynamic Type », en `rem` pour respecter le zoom système)
| Rôle | Taille / interligne | Graisse | Usage |
|---|---|---|---|
| Large title | 34 / 41 | 700 | Titre d'onglet (se compacte au scroll en 17/22 600) |
| Title 2 | 22 / 28 | 700 | Titre de sheet |
| Title 3 | 20 / 25 | 600 | Titres de section importants |
| Headline | 17 / 22 | 600 | Titre de ligne de tâche |
| Body | 17 / 22 | 400 | Texte courant, champs |
| Subhead | 15 / 20 | 400 | Raison d'une tâche, sous-titres |
| Footnote | 13 / 18 | 400 | En-têtes de section (MAJUSCULES, +0,02em), métadonnées |
| Caption | 12 / 16 | 500 | Badges, compteurs, légendes d'agenda |

Police : `system-ui, -apple-system, "SF Pro Text", Roboto, "Segoe UI Variable", sans-serif`.
Chiffres tabulaires (`font-variant-numeric: tabular-nums`) pour heures, compteurs, pourcentages.

### Couleur (OKLCH, clair + sombre, contraste AA vérifié)
- **Fonds** : `bg` (gris chaud très clair / quasi-noir), `surface` (cartes, lignes), `surface-2`
  (champs, segments), `separator` (hairline 0,5 px).
- **Texte** : `label` (primaire), `label-2` (secondaire, raisons ; aussi les placeholders,
  ≥ 5,6:1 dans les deux thèmes), `label-3` (tertiaire **jamais pour du texte** : icônes décoratives
  et piste éteinte du `Switch`, ≥ 3:1 sur `surface`, SC 1.4.11).
- **Accent** : indigo calme (`accent`), utilisé pour l'action principale, la sélection, les liens.
- **Sémantique** : `late` (corail doux, jamais rouge vif ; en clair ≥ 4,5:1 sur `bg`, `surface` et
  `surface-2`), `done` (vert sauge ; en clair, texte `on-accent` dessus 5,43:1 et `done` sur
  `done-soft` 4,82:1), `warn` (ambre, alertes d'équité), `info` (bleu).
- **Membres** : 8 teintes à luminosité égale (`member-1`…`member-8`) attribuées à l'arrivée dans le
  foyer, modifiables ; utilisées pour avatars, pastilles d'owner, événements d'agenda, jauges.
- Tags de déclenchement : 🤖 auto et 🧠 manuel en emoji + libellé accessible, jamais en couleur seule.

### Espacement, formes, profondeur
- Grille de 4 px ; marges d'écran 16 px (20 px ≥ 390 px de large) ; sections espacées de 24-32 px.
- Rayons : 10 (champs, boutons), 14 (lignes groupées, cartes), 22 (sheets), 9 / 7 (piste et pastille
  du contrôle segmenté), complet (pastilles, avatars).
- Ombres très légères en clair, aucune en sombre (élévation par la couleur de surface) ; pastilles
  de segment et d'interrupteur : tokens `shadow-segment` / `shadow-thumb`.
- Matériaux : barre d'onglets et en-tête compact en `backdrop-filter: saturate(180%) blur(20px)`
  sur fond semi-transparent.

### Mouvement (Motion)
- Ressort standard : `{ type: "spring", stiffness: 420, damping: 36 }` ; doux : `260 / 30`.
- Valider une tâche : la case se remplit (180 ms), petite vibration (Android), la ligne glisse vers
  « Fait aujourd'hui » via animation de layout ; toast « Annuler » 5 s.
- Sheets : entrée en ressort, fermeture par glisser vers le bas (seuil 30 % ou vélocité), fond assombri.
- Navigation entre onglets : fondu croisé court (View Transitions API) ; pas de glissement latéral.
- `prefers-reduced-motion` : toutes les animations deviennent des fondus ≤ 120 ms.

### Iconographie
- UI : Lucide (trait 1,75, 20-24 px). Tâches : emoji choisi par l'utilisateur (sélecteur sobre par
  catégories : maison, linge, cuisine, animaux, jardin, admin, courses, enfants).

## 3. Composants (dans `src/web/components/ui/`)

| Composant | Notes |
|---|---|
| `AppShell` | Safe areas (`env(safe-area-inset-*)`), fond `bg`, barre d'onglets fixe, bandeau hors-ligne. |
| `LargeTitle` | Grand titre + actions à droite (avatar profil, `+`) ; se compacte au scroll (sticky, flou). |
| `TabBar` | 4 onglets icône + libellé (Aujourd'hui, Tâches, Agenda, Foyer) ; badge discret (propositions). |
| `SegmentedControl` | Moi / Foyer ; Mois / Semaine / Jour. Pastille animée (layoutId). |
| `ListSection` | Liste groupée en encart : en-tête Footnote, lignes séparées par hairline, pied optionnel. |
| `TaskRow` | Case ronde (ou anneau d'étapes) · emoji · titre · raison · tags · avatar owner (mode Foyer). Swipe → valider (vert) / Ça urge (indigo). |
| `StepRing` | Anneau de progression des étapes (n/N), étape en retard = arc `late`. |
| `Avatar`, `AvatarStack` | Emoji ou initiales sur teinte membre ; tailles 24/32/44/72. |
| `Badge` | 🤖/🧠, ⏰ en retard, « à valider ». |
| `Sheet` | Bottom sheet à crans (moyen/grand), poignée, titre centré, actions Annuler/OK en haut (iOS). |
| `ConfirmDialog` | Destructif = bouton `late`, libellé explicite (« Supprimer la routine »). |
| `Toast` | Bas d'écran au-dessus des onglets, action optionnelle (« Annuler »), 5 s. |
| `EmptyState` | Illustration emoji, phrase calme, action principale. |
| `Field` : `TextField`, `Stepper`, `WeekdayPicker` (7 pastilles L M M J V S D), `MemberPicker` (avatars), `Switch`, `WeightPicker` (1-2-3), `EmojiPicker`. |
| `EquityBar` | Barre empilée par membre (teintes membres), repère 60 %, légende accessible. |
| `Calendar` : `MonthGrid`, `WeekTimeline`, `DayList` | Pastilles colorées par owner, aujourd'hui entouré accent. |
| `Skeleton` | Formes des vraies lignes, shimmer désactivé si mouvement réduit. |

## 4. Écriture (UI en français)

- Tutoiement, phrases courtes, verbe d'action : « Valider », « Je prends », « Ça urge ».
- Raisons concrètes : « Prévue aujourd'hui (mer.) », « 4 j sans — max 3 j », « Étape « Étendre » à toi depuis 2 h ».
- Jamais de culpabilisation : « En retard » plutôt que « Oubliée » ; l'alerte d'équité propose un levier
  (« Passer en 🤖 », « Proposer un échange »).
- Dates relatives jusqu'à 6 jours (« demain », « jeudi »), puis « 12 déc. ».

## 5. Accessibilité (WCAG 2.2 AA)

Contraste ≥ 4,5:1 (texte) / 3:1 (UI) dans les deux thèmes ; focus visible (anneau 2 px accent,
décalé) ; ordre de tabulation logique ; chaque geste a un équivalent bouton (swipe → menu de ligne) ;
`aria-live="polite"` pour les toasts ; libellés explicites sur les icônes seules ; respect du zoom
texte jusqu'à 200 % sans perte.

Le socle est mécanisé : `jsx-a11y` (oxlint) sur le JSX et axe (`@axe-core/playwright`) sur chaque
écran de `e2e/screens.ts`, en clair et en sombre (`e2e/a11y-screens.spec.ts`), avec les tags WCAG 2.1
A/AA + SC 2.5.8 et un échec inconditionnel sur le zoom bloqué (`meta-viewport`). Les règles axe
`best-practice` (repères, ordre des titres) restent hors périmètre.

## 6. Vérification

Chaque ticket UI joint des captures Playwright (iPhone 15, clair + sombre) des écrans touchés ; la
revue de design les compare à ce document et aux maquettes de référence. Un écart non justifié est un
finding bloquant.
