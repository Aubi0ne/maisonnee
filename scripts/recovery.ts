// Commande opérateur (ADR 0011) : quand plus aucun admin n'a accès au foyer, c'est le seul recours.
// `bun run recovery "<nom du membre>"` affiche un lien de récupération (24 h, usage unique) pour
// le membre actif de ce nom (casse indifférente). Lit DATABASE_PATH et ORIGIN comme le serveur ;
// dans le conteneur : `docker exec maisonnee bun run recovery "Alex"`. Le lien remplace le précédent.
import { existsSync } from "node:fs";
import { systemClock } from "../src/modules/clock";
import { issueRecoveryLinkByName } from "../src/modules/recovery/server";
import { openStorage } from "../src/modules/storage/server";
import { loadConfig } from "../src/server/config";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const name = process.argv.slice(2).join(" ").trim();
if (name.length === 0) fail('Usage : bun run recovery "<nom du membre>"');

let config;
try {
  config = loadConfig(process.env);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
if (!existsSync(config.databasePath)) fail(`Base introuvable : ${config.databasePath}`);

const storage = openStorage(config.databasePath);
try {
  const issued = issueRecoveryLinkByName(storage, systemClock, name);
  if (!issued.ok) fail(`Aucun membre actif nommé « ${name} » dans ce foyer.`);
  console.log(`${config.origin}/recuperation#${issued.token}`);
} finally {
  storage.close();
}
