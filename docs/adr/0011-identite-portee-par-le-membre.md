# Identité portée par le Membre : pas d'entité « compte », un seul foyer par instance

Les passkeys et les sessions sont rattachées directement au **Membre** : un membre = une personne
dans un foyer, il n'existe pas d'entité « compte » ou « personne » au-dessus. La création d'un foyer
n'est possible que sur une instance vide (garde côté serveur) ; ensuite on n'entre que par
invitation ou par lien de récupération. Le multi-foyers est hors V1 (spec §2) : modéliser dès
maintenant un compte porteur de plusieurs adhésions coûterait une table, des jointures et des
écrans de choix de foyer pour un besoin hypothétique. Le `householdId` présent partout (ADR 0003)
garde la porte ouverte : le jour venu, une migration 1:1 membres → comptes suffit.

Status: accepted

Considered Options:
- Entité `Account` dès la V1 (passkeys et sessions au compte, `Member` = adhésion) : prête pour le
  multi-foyers, mais complexité sans usage en V1.
- Création de foyer libre : n'importe qui sur le tailnet pourrait créer un second foyer, que l'UI
  ne sait pas gérer.

Consequences:
- Un appareil déjà connecté qui ouvre une invitation est refusé (« Tu fais déjà partie d'un foyer »).
- Si plus aucun admin n'a accès, le seul recours est la commande opérateur de récupération sur le serveur.
