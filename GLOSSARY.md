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
devient un nouveau membre. _Avoid_ : membre supprimé, désactivé.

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

**Routine** (`Task` de `kind: recurring`) : tâche qui revient selon un rythme et/ou un délai max.

**Ponctuelle** (`Task` de `kind: once`) : tâche unique, avec échéance optionnelle.

**Owner** (`ownerId`) : le membre qui pense + déclenche + fait la tâche. _Avoid_ : assigné, responsable.

**Rythme** (`Schedule`) : jours de semaine fixes ou « tous les N jours ». _Avoid_ : récurrence, fréquence.

**Délai max** (`maxDelayDays`) : garde-fou qui rend une routine due N jours après sa dernière validation.

**Due** (`isDue`) : une tâche est due quand elle doit être faite aujourd'hui (cf. spec §4.1).
**En retard** : due depuis un jour précédent, ou étape dont le délai est écoulé.

**Déclenchement** (`trigger: auto | manual`) : 🤖 l'app y pense (rappels auto) ou 🧠 quelqu'un doit y
penser (charge mentale). _Avoid_ : mode, type.

**Étape** (`Step`) : sous-tâche ordonnée d'une routine séquentielle, avec owner et délai après la précédente.

**Cycle** (`Cycle`) : une occurrence d'une routine séquentielle, de la 1re étape à la validation.

**Valider** (`complete`) : marquer une tâche ou une étape comme faite. _Avoid_ : cocher (geste), terminer.

**Coup de main** : validation faite par un autre membre que l'owner ; tracée, n'en change pas l'owner.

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
