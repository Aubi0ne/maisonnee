# Stockage : un module `storage` qui parle métier, seul à connaître SQLite et Drizzle

Toute la persistance passe par `src/modules/storage/server.ts` : `openStorage(path)` renvoie un
`Storage`, intersection de **sections** métier (`HealthSection`, puis `HouseholdSection`,
`TasksSection`…), chacune dans `lib/server/sections/<contexte>.ts`. Une opération atomique = une
méthode (la section décide de la transaction) ; les autres modules appellent ces opérations et ne
voient jamais une table ni du SQL. Le schéma Drizzle reste unique (`lib/server/schema.ts`, ADR 0003)
pour que les clés étrangères entre contextes et les migrations `drizzle-kit` restent simples. La
règle de seam `sqlite-only-in-storage` refuse `bun:sqlite` et `drizzle-orm` partout ailleurs.

Status: accepted

Considered Options:
- Tables et requêtes dans chaque module de domaine : meilleure localité, mais les clés étrangères
  entre contextes obligent à exporter des tables (le stockage fuit dans les interfaces) et le schéma
  se disperse.
- Adaptateur mémoire + suite de contrat partagée (comme Cookout) : écarté. Un seul adaptateur est un
  seam hypothétique (cf. skill codebase-design) ; SQLite tourne en process sur un fichier temporaire
  en quelques millisecondes et c'est déjà la vraie base (ADR 0009). À reconsidérer seulement si une
  deuxième base devient nécessaire.

Consequences:
- Les tests d'API passent par `createTestApp()` (`src/testing/`) sur une vraie base temporaire ;
  un état impossible à créer par l'interface s'obtient en étendant `src/testing`, jamais en SQL.
- Le seed démo (`scripts/seed`) appelle les opérations du stockage, comme l'application.
