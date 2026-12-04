# Équité à seuil relatif ; inbox sans assigné par défaut

Le seuil de 60 % (spec §4.6) est conçu pour un couple ; à trois, il ne se déclencherait presque
jamais. Le seuil est **1,2 × la part équitable** (60 % à deux, 40 % à trois). La charge porte sur les
tâches actives qui ont un owner (inbox, terminées et supprimées exclues), une étape portant sa part des
poids de sa routine. L'**assigné par défaut par capacité** (§4.7) est reporté hors V1 : il exige une
notion de modèle de ponctuelle qui n'existe pas, et pré-remplir l'owner du formulaire couvre le besoin.

Status: accepted

Consequences:
- `owner_id` devient nullable, contraint aux ponctuelles (inbox).
