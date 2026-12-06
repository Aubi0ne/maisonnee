# Contrat d'architecture pour les agents

But : **rendre le changement localement évident globalement correct**. Un contributeur — humain ou
agent — arrive avec un prompt étroit, quelques fichiers proches et **aucun modèle complet du
système**. L'architecture ne peut donc pas supposer qu'il lira le repo ; elle met le bon chemin là
où il se tient, et fait échouer les autres bruyamment.

Ce document est le point d'entrée : il résume les décisions des ADR et dit **comment chacune est
mécanisée**. Une règle sans mécanisme n'est pas une règle (ADR 0014), c'est un vœu.

## 1. Comportements prévisibles de l'agent

Ce ne sont pas des défauts à corriger, ce sont des **entrées de conception**.

| Comportement observé | Conséquence de conception |
| --- | --- |
| Recopie le pattern le plus proche | Le pattern le plus proche doit être le bon : un module exemplaire par type de chose, et on supprime vite les mauvais exemples |
| Édite le fichier déjà ouvert | Le bon fichier doit être le plus évident : tout ce qui concerne un domaine vit dans son module |
| Prend le chemin le plus court qui compile | Le chemin correct doit être le plus court ; les raccourcis échouent au lint, aux types ou aux seams |
| N'ose pas supprimer du code dont il ne voit pas les appelants | Les appelants doivent être découvrables (un dossier par module, des entrées explicites) pour que le code mort soit visiblement mort |
| Suit l'implémentation demandée même si elle viole un invariant | L'invariant doit être mécanique : la demande échoue avec une erreur qui nomme le chemin supporté |

## 2. Les cinq règles

| # | Règle | Comment c'est mécanisé ici | Preuve que ça mord | Non couvert |
| --- | --- | --- | --- | --- |
| 1 | Le chemin conventionnel demande moins de décisions que le raccourci | Un domaine = `src/modules/<nom>/` avec `index.ts` (pur), `server.ts`, `web.tsx` ; `src/` ne contient que `modules/`, `server/`, `web/`, `testing/` (ADR 0012) | `src-layout`, `web-layout`, `server-layout` dans `.dependency-cruiser.cjs` + canaries | Le nom des fichiers à l'intérieur d'un module |
| 2 | Une dépendance interdite échoue mécaniquement | `bun run seams` : entrées seules publiques, pur/serveur/web étanches, pas de cycle | ~20 règles + canaries (`scripts/canaries/`) | Les imports dynamiques et les contournements volontaires |
| 3 | Chaque valeur durable a un seul écrivain | SQL uniquement dans `src/modules/storage` ; l'heure uniquement par `Clock` (`src/modules/clock`) ; client RPC uniquement dans `src/web/lib/api.ts` ; libs UI uniquement dans `src/web/components/ui/` | `sqlite-only-in-storage`, `rpc-client-only-in-api`, `ui-libs-only-in-design-system`, `no-restricted-globals` (`Date`), `no-restricted-properties` (`Temporal.Now`) | Le cache React Query (état serveur en lecture) et l'état local d'un composant |
| 4 | Le travail produit ajoute des fichiers isolés, pas des branches dans des racines partagées | Les routes se composent dans `src/server/app.ts` ; les écrans vivent dans `src/modules/<nom>/web.tsx` ; un écran capturé s'enregistre dans `e2e/screens.ts` | `web-layout`, `server-layout`, `tests-in-tests-folders` | `src/web/lib/i18n/fr.ts` est un point de conflit assumé ; `e2e/screens.ts` est un registre partagé |
| 5 | Les exceptions sont étroites, explicites et relues comme des changements d'architecture | `docs/lint-opt-outs.md` ; une ADR pour changer une règle ; un canary par règle ; `scripts/agent-guard.sh` en local et en CI (`allow-guard-changes` pour les seuls fichiers protégés) | `adr` (append-only), `scripts/canaries/canaries.test.ts`, job `guard` de `.github/workflows/ci.yml` | Une exception locale non écrite reste invisible |

## 3. Les noms publics du domaine

| Nom | Ce que c'est | Où il vit | Comment on le crée | Comment on le découvre | Vérifié par |
| --- | --- | --- | --- | --- | --- |
| **Module** | Un domaine métier | `src/modules/<nom>/` | Ajouter le dossier + ses trois entrées | Le nom du dossier | seams (entrées seules publiques) |
| **Entrée** | La surface publique d'un module | `index.ts`, `server.ts`, `web.tsx` | Exporter depuis l'entrée, jamais depuis `lib/` | Import par l'entrée uniquement | `entry-points-only-*` |
| **Écran** | Une page de la PWA | `src/modules/<nom>/web.tsx` + route mince dans `src/web/routes/` | Ajouter la route et l'écran | `src/web/routes/` | seams + E2E |
| **Capture** | Un écran photographié pour la revue de design | `e2e/screens.ts` | Ajouter une entrée `Screen` | `bun run shots` | `scripts/shots.ts` |
| **Carte de feature** | Ce qui doit être vrai pour un écran, et la commande qui le prouve | `docs/features/<écran>.md` | Copier `_template.md` | `bun run features` | `scripts/features.ts` (étape de `check`) |
| **Seed de démo** | Les données d'une instance seedée | `scripts/seed/` | Ajouter au contenu du seed | `bun run shots`, `bun run e2e` | `scripts/seed/seed.test.ts` |
| **Stockage** | Le seul écrivain SQL | `src/modules/storage/` | Ajouter une section métier | Les opérations exportées par `server.ts` | `sqlite-only-in-storage` |

## 4. Une erreur doit nommer le chemin supporté

Quand un garde-fou refuse quelque chose, son message dit quoi faire à la place :

- `Date` interdit → « Temporal dans le fuseau du foyer, instant reçu en paramètre (ADR 0008) ».
- `Temporal.Now` interdit → « recevoir une horloge (`Clock`) en paramètre (ADR 0008) ».
- `describe` interdit → « tests plats (ADR 0009) : un test de premier niveau qui crée son propre
  contexte (`src/testing`) ».
- Import de `lib/` d'un autre module → la règle `entry-points-only-across-modules` nomme les trois
  entrées autorisées.

Un nouveau garde-fou sans message utile est un garde-fou qui sera contourné.

## 5. Dette de guardrails (assumée, pas oubliée)

- **Identifiants non typés** : `MemberId`, `TaskId` et `CompletionId` sont des `string`
  interchangeables. Un type marqué (`string & { readonly __brand: "TaskId" }`) supprimerait une
  classe entière d'erreurs. Candidat prioritaire.
- **Invariants métier dans les tests, pas dans les types** : couverture anticipée, fuseau du foyer,
  idempotence des validations. Les propriétés fast-check les tiennent ; le compilateur non.
- **Accessibilité et gestes** : rôles, noms accessibles, textes alternatifs, zoom non bloqué et
  cibles tactiles 24 px (SC 2.5.8) sont mécanisés par `jsx-a11y` (oxlint) et axe sur chaque écran de
  `e2e/screens.ts`, en clair et en sombre (`e2e/a11y-screens.spec.ts`). Les gestes (swipe), l'ordre
  de tabulation réel et les règles axe `best-practice` restent vérifiés par revue.
- **Commentaires** : aucune règle. Les commentaires d'historique (« ceci a été changé pour la PR
  #N ») restent possibles.
- **Taille des PR** : pas de plafond. Un ticket vertical peut produire 4 500 lignes ; c'est le
  découpage produit qui limite, pas la CI.
- **Cartes de feature (`bun run features`)** : vérifient que les commandes, scripts, fichiers de
  test et écrans cités existent, sans exécuter les commandes ni vérifier que le titre exact du test
  attendu est présent.
- **Couverture par cartes de feature** : la majorité des écrans restent sans carte (`bun run
  features` les signale en avertissement non bloquant).
- **Protection de branche GitHub absente** : `scripts/agent-guard.sh` tourne désormais en CI, mais
  sans règle de protection exigeant les statuts sur `main`.

Chaque ligne de cette liste est un candidat pour l'échelle de correction ci-dessous.

## 6. L'échelle de correction

Quand un agent (ou un humain) répète une erreur, on monte l'échelle — du plus fort au plus faible :

1. **Rendre l'erreur impossible** : changer la structure, le type ou l'API pour qu'elle ne
   s'écrive pas.
2. **La faire échouer en CI** : lint, typecheck, seam, test, carte de feature.
3. **Écrire un skill ou une règle** : utile, mais l'agent peut l'oublier.
4. **La rattraper en review humaine** : le pire étage, celui qui coûte ton attention.

Une correction qui reste à l'étage 4 est une dette : elle reviendra. Le passage à l'étage 2 exige
**trois choses dans le même changement** : la règle, un **canary** qui prouve qu'elle mord, et la
correction des **instances existantes** (sinon l'agent les recopie).

`bun run guardrail:mine` agrège les findings des runs T3 et propose les motifs récurrents :
c'est le point de départ de la montée, pas la montée elle-même.

## 7. Ce que ce contrat ne fait pas

Il ne dit pas si le produit est le bon. Les garde-fous garantissent que le code fait ce qu'il dit ;
seuls le cadrage (grill, ticket) et la démo (E2E, captures, app qui tourne) disent si c'est ce que
le foyer attend.

Status: accepted (ADR 0017)
