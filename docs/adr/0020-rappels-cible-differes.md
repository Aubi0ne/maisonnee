# Rappels : une cible, 24 h par cible, différés plutôt que perdus

Un rappel vise une **cible** : la tâche, ou une étape d'un cycle. La limite de 24 h de la spec (§4.4)
se compte **par cible**, partagée entre rappel auto et Ça urge, pour qu'un rappel sur l'étape 1 ne
bloque pas celui de l'étape 2. Un rappel auto part au premier tick hors heures calmes du jour où la
cible devient due (routines et ponctuelles 🤖 dues ; étapes en retard quel que soit le
déclenchement, jamais « dans la foulée »), puis au plus une fois par 24 h tant qu'elle le reste. Un
rappel qui tombe en heures calmes est **différé** à leur fin, pas abandonné ; à l'envoi, la cible est
revérifiée (déjà validée = pas d'envoi). Le rappel est écrit **avant** l'envoi (verrou anti-doublon,
ADR 0007) et apparaît dans l'activité. L'envoi passe par un port `PushSender` injecté (`web-push` +
VAPID en production, enregistreur en test, E2E et démo).

Status: accepted

Considered Options:
- Limite par tâche (lettre de la spec) : une routine séquentielle ne rappellerait qu'une étape par jour.
- Rappel unique par jour prévu : une tâche en retard tomberait dans le silence.
- Abandonner les rappels en heures calmes : un Ça urge du soir serait perdu sans que le demandeur le sache.

Consequences:
- « Fait ✓ » est authentifié par le cookie de session depuis le service worker, avec un identifiant
  de validation généré côté client (ADR 0015) ; tout échec ouvre la fiche. Safari iOS n'affichant
  pas les actions de notification, un tap y ouvre la fiche avec Valider en évidence.
- Une notification par cible (même `tag`) : la plus récente remplace l'ancienne.
- Ça urge part immédiatement hors heures calmes, sans annulation possible.
- Sans VAPID, le serveur refuse de démarrer en production ; ailleurs, enregistreur et « Notifications
  indisponibles ».
- Les propositions déclenchent aussi un push (au valideur, à leur création), hors limite de 24 h mais
  dans les heures calmes : une acceptation tacite sans prévenir serait injuste.
- `/api/health` passe en erreur si le dernier tick du scheduler date de plus de 3 min.
