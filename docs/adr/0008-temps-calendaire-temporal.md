# Calcul calendaire avec Temporal, dans le fuseau du foyer

Toute la logique de « jour » (échéance, rythme, heures calmes, agenda) passe par l'API Temporal
(`temporal-polyfill`, natif si disponible) dans le fuseau du foyer (`Europe/Paris` par défaut),
jamais dans celui du serveur (UTC) ni via `Date` local. Le domaine reçoit l'instant courant en
paramètre (horloge injectable) : aucun test ne dépend de l'heure réelle.

Status: accepted

Considered Options:
- `Date` + `Intl` (Mentalow) : a produit des bugs de jour en UTC vs Paris (cf. PR #84 de Mentalow).
- date-fns + @date-fns/tz : correct mais API moins expressive que `PlainDate`/`ZonedDateTime`.
