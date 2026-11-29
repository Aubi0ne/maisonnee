# Maisonnée

Gestion des tâches d'un foyer centrée sur la charge mentale : chaque tâche a un owner qui y pense,
la déclenche et la fait. UI en français, code en anglais (terme code entre parenthèses).

## Foyer

**Foyer** (`Household`) : groupe de membres qui partagent des tâches, avec un fuseau, des heures calmes
et une règle de validation. _Avoid_ : maison, famille, groupe.

**Membre** (`Member`) : personne d'un foyer, avec un rôle, un nom, un avatar et une teinte.
_Avoid_ : utilisateur, compte.

**Profil** : écran du membre connecté, ouvert depuis son avatar (`?profil`), où il règle son nom, son
avatar, sa teinte, son thème et ses passkeys, et se déconnecte. Ce n'est pas un compte : l'identité
reste portée par le membre. _Avoid_ : compte.

**Admin** / **membre** (`role: admin | member`) : l'admin gère les règles du foyer et les invitations ;
tous voient tout. _Avoid_ : propriétaire (réservé à « owner » d'une tâche).

**Ancien membre** (`Member` retiré) : membre retiré du foyer par un admin ; il ne peut plus se
connecter mais son nom reste visible dans l'historique. S'il revient par une nouvelle invitation, il
devient un nouveau membre. Ses tâches et étapes passent à l'admin qui le retire. _Avoid_ : membre
supprimé, désactivé.

**Teinte** (`tint`) : couleur propre à un membre dans son foyer, qui l'identifie partout (avatar,
pastilles, agenda, jauges). _Avoid_ : couleur (trop générique), thème.

**Invitation** (`Invitation`) : lien à usage unique, valable 7 jours, par lequel une personne rejoint
le foyer comme membre. _Avoid_ : code, parrainage.

**Lien de récupération** (`RecoveryLink`) : lien à usage unique, généré par un admin pour un membre
existant qui a perdu l'accès, qui lui permet d'enregistrer une nouvelle passkey. _Avoid_ : réinitialisation,
mot de passe oublié.

**Passkey** (`Passkey`) : clé d'accès d'un membre, liée à un appareil ou à son trousseau ; seul moyen
de se connecter. _Avoid_ : mot de passe, identifiant, compte.

## Tâches

**Tâche** (`Task`) : unité de travail owned, récurrente ou ponctuelle. _Avoid_ : todo, item, corvée.

**Routine** (`Task` de `kind: recurring`) : tâche qui revient selon un rythme et/ou un délai max
(au moins l'un des deux).

**Ponctuelle** (`Task` de `kind: once`) : tâche unique, avec échéance optionnelle ; une fois validée,
elle est **terminée** et sort des vues actives.

**Échéance** (`dueDate`) : jour calendaire à partir duquel une ponctuelle est due. _Avoid_ :
deadline, date limite.

**Owner** (`ownerId`) : le membre qui pense + déclenche + fait la tâche. _Avoid_ : assigné, responsable.

**Rythme** (`Schedule`) : jours de semaine fixes, ou « tous les N jours » (1 à 365) à partir d'une
**date de départ** (ancré sur le calendrier, pas sur la dernière validation). _Avoid_ : récurrence,
fréquence.

**Jour prévu** (`occurrence`) : jour calendaire où le rythme fait revenir une routine. Il est
**couvert** par une validation ; une validation faite alors que la routine n'est pas due couvre le
prochain jour prévu. _Avoid_ : occurrence (en UI), créneau.

**Date d'effet** (`scheduleEffectiveFrom`) : jour à partir duquel le rythme actuel compte (création
ou dernière modification du rythme) ; les jours prévus antérieurs sont ignorés.

**Délai max** (`maxDelayDays`) : garde-fou glissant (1 à 365 j) qui rend une routine due N jours
après sa dernière validation, quel que soit le rythme.

**Due** (`isDue`) : une tâche est due quand elle doit être faite aujourd'hui : un jour prévu non
couvert est passé ou atteint, le délai max est atteint (ou dès la création pour une routine sans
rythme), ou l'échéance est arrivée. Elle le reste jusqu'à validation.

**En retard** (tâche) : due depuis un jour antérieur à aujourd'hui. **Étape en retard** : la
précédente est faite et son délai est écoulé ; une étape en retard ne met pas la routine en retard.
Reste en retard jusqu'à validation. _Avoid_ : oubliée, en souffrance.

**Raison** (`Reason`) : phrase courte qui dit pourquoi une tâche est là aujourd'hui (« 3 j sans · max 3 j »).

**Déclenchement** (`trigger: auto | manual`) : 🤖 l'app y pense (rappels auto) ou 🧠 quelqu'un doit y
penser (charge mentale). _Avoid_ : mode, type.

**Étape** (`Step`) : sous-tâche ordonnée d'une routine séquentielle (2 à 10 étapes), avec owner et
délai après la précédente (« dans la foulée » = délai nul, jamais en retard).

**Étape en cours** : première étape non cochée du cycle ; la routine apparaît chez son owner.

**Cycle** (`Cycle`) : déroulé des étapes d'une routine séquentielle, de la 1re étape cochée à la
validation par la dernière. **Remis à zéro** quand on ajoute, retire ou réordonne des étapes. _Avoid_ :
occurrence (c'est le jour prévu), tour.

**Valider** (`complete`) : marquer une tâche ou une étape comme faite. _Avoid_ : cocher (geste), terminer.

**Validation** (`Completion`) : trace immuable d'une tâche faite (qui, quand). L'état d'une tâche s'en déduit.

**Annuler** (`cancel`) : rendre une validation du jour sans effet (elle reste dans l'activité, barrée) ;
l'état redevient exactement celui d'avant. _Avoid_ : supprimer, défaire.

**Décocher** (`uncheck`) : retirer une étape cochée du cycle en cours, et les suivantes avec elle.

**Coup de main** : validation faite par un autre membre que l'owner (de la tâche ou de l'étape) ;
tracée, n'en change pas l'owner.

**Tâche supprimée** : tâche retirée des vues mais conservée avec son activité ; restaurable par
« Annuler » juste après. _Avoid_ : archivée.

**Inbox** (`Inbox`) : ponctuelles sans owner, en libre-service ; « Je prends » = devenir owner.

## Rappels

**Rappel** (`Nudge`) : notification push à l'owner d'une tâche ou d'une étape. _Avoid_ : relance, alerte.

**Rappel auto** : rappel envoyé par l'app pour une tâche 🤖 due ou une étape en retard.

**Ça urge** : demande de rappel faite par un membre sur la tâche d'un autre, sans texte libre.

**Heures calmes** (`quietHours`) : plage sans aucun push (défaut 21 h – 8 h, fuseau du foyer).

## Gouvernance et équité

**Proposition** (`Proposal`) : création, modification ou suppression de tâche en attente de validation ;
acceptée tacitement après 48 h.

**Poids** (`weights: { execution, thinking }`) : notes 1-3 d'exécution (temps + pénibilité) et de
pensée (anticipation + décision).

**Charge à penser / à faire** : part des poids pensée (tâches 🧠) / exécution portée par chaque membre.

**Seuil de tolérance** : 60 % ; au-delà, alerte douce, jamais de classement.

**Activité** (`Activity`) : journal immuable de qui a fait quoi et quand.
