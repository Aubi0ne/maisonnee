# Horloge figée pour les captures et l'E2E, interdite hors localhost

Les captures de revue de design doivent reproduire les maquettes (« Mardi 24 novembre », « Faite à
13:20 », « en retard depuis 2 h »), ce qui exige un temps déterministe. Le serveur accepte une
variable `FROZEN_NOW` (instant ISO) qui remplace l'horloge système ; `scripts/with-server.ts` la
transmet et Playwright fige l'horloge du navigateur (`page.clock`) au même instant (mardi 24 nov.
2026, 18:30 Europe/Paris). Comme ces serveurs tournent en `NODE_ENV=production`, la garde ne peut
pas reposer sur `NODE_ENV` : `config.ts` refuse de démarrer si `FROZEN_NOW` est défini alors que
`RP_ID` n'est pas `localhost`, si bien qu'une horloge figée ne peut jamais tourner sur le vrai
domaine. Le démarrage logue un avertissement et `/api/health` expose `frozenClock: true`.

Status: accepted

Considered Options:
- Seed relatif à l'heure réelle : captures instables selon l'heure de lancement (une validation
  « il y a 3 h » tombe la veille à 1 h du matin).
- Garde sur `NODE_ENV` : inopérante, `shots` et `e2e` lancent le build de production.

Consequences:
- La procédure de déploiement ne mentionne pas `FROZEN_NOW`.
