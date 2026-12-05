# Foyer

Ticket : #54 · Glossaire : Foyer, Heures calmes, Règle de validation · ADR 0021.

## Ce que ça fait

L'onglet Foyer montre le nom du foyer et ses membres. Un admin y règle les **heures calmes** — début
et fin à l'heure pleine, entre 0 et 23, avec une plage qui peut passer minuit (défaut 21 h – 8 h) — et
la **règle de validation** : tout autre membre (défaut) ou seulement les admins. Les autres membres
ouvrent les mêmes réglages en lecture seule. Les changements sont enregistrés tout de suite, sans
proposition, et le résumé reste visible sur l'écran Foyer.

## Preuves

| Critère | Commande | Preuve attendue |
| --- | --- | --- |
| La plage est active entre ses bornes, peut passer minuit et suit les changements d'heure du fuseau | `bun test src/modules/household/tests/quietHours.test.ts` | Les cas 21 h–8 h, heure d'été/hiver et les propriétés fast-check passent |
| Un admin change les réglages, un membre est refusé, une plage vide ou une règle inconnue est rejetée | `bun test src/modules/household/tests/settings.test.ts` | Les défauts, l'écriture admin et les refus passent |
| `PATCH /api/household/settings` renvoie le foyer à jour, 403 à un membre et 400 aux réglages invalides | `bun test src/server/tests/household-settings.test.ts` | Les statuts et l'état relu par `GET /api/me` passent |
| Un admin règle 22 h–7 h et « Admins », un membre invité les lit sans bouton d'enregistrement | `bun run e2e` | `un admin règle les heures calmes et qui valide, un membre les lit sans les changer` passe |
| Un échec réseau garde la saisie, l'annonce et « Réessayer » l'enregistre | `bun run e2e` | `un échec d'enregistrement garde la saisie et propose de réessayer` passe |
| Les réglages sont adressables par `?reglages` et se referment par « Fermer » | `bun run e2e` | `les réglages sont adressables par ?reglages et « Fermer » les referme` passe |
| L'apparence claire et sombre des réglages est conforme | `bun run shots` | `foyer-reglages-{light,dark}.png` sont produites |

## Écrans

- `foyer`
- `foyer-reglages`

## Hors périmètre

- Différer un rappel qui tombe pendant les heures calmes et l'envoyer à leur fin : ticket T3.
- L'application de la règle de validation aux propositions (acceptation, refus, 48 h) : ADR 0021,
  vague suivante.

## Risques connus

- La règle de validation est stockée et réglable mais aucun parcours de proposition ne la lit encore
  (hors périmètre) : la preuve E2E couvre le réglage, pas son effet.
- Le calcul de fin d'heures calmes gère les heures sautées et répétées des changements d'heure ; les
  propriétés fast-check couvrent cinq fuseaux, pas les transitions à la demi-heure.
- Un changement de fuseau du foyer n'existe pas encore dans cet écran : les heures sont interprétées
  dans le fuseau enregistré à la création.
