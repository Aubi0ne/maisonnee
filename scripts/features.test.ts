import { expect, test } from "bun:test";
import { parseFeatureMap, screensFromRegistry, validateFeatureMap, type World } from "./features";

const VALID = `# Aujourd'hui

## Ce que ça fait

Le foyer voit ses tâches du jour.

## Preuves

| Critère | Commande | Preuve attendue |
| --- | --- | --- |
| Le jour est celui du foyer | \`bun run e2e\` | Le test passe |
| L'état est dérivé | \`bun test src/modules/tasks/tests/rules.test.ts\` | Les propriétés passent |

## Écrans

- \`aujourd-hui\`

## Hors périmètre

La création : #32.

## Risques connus

Aucun.
`;

const world: World = {
  screens: new Set(["aujourd-hui", "taches"]),
  scripts: new Set(["e2e", "shots"]),
  exists: (path) => path === "src/modules/tasks/tests/rules.test.ts",
};

const reasons = (markdown: string): readonly string[] =>
  validateFeatureMap(parseFeatureMap("test.md", markdown), world).map((problem) => problem.reason);

test("une carte complète est valide et ses preuves sont lues", () => {
  const map = parseFeatureMap("aujourdhui.md", VALID);
  expect(map.title).toBe("Aujourd'hui");
  expect(map.screens).toEqual(["aujourd-hui"]);
  expect(map.proofs.map((proof) => proof.command)).toEqual([
    "bun run e2e",
    "bun test src/modules/tasks/tests/rules.test.ts",
  ]);
  expect(validateFeatureMap(map, world)).toEqual([]);
});

test("une section obligatoire manquante est refusée", () => {
  expect(reasons(VALID.replace("## Risques connus", "## Autre"))).toContain(
    "section « ## Risques connus » absente",
  );
});

test("un écran absent du registre est refusé", () => {
  expect(reasons(VALID.replace("`aujourd-hui`", "`ecran-fantome`"))).toContain(
    "écran inconnu de e2e/screens.ts : ecran-fantome",
  );
});

test("un script absent de package.json est refusé", () => {
  expect(reasons(VALID.replace("bun run e2e", "bun run inexistant"))).toContain(
    "script inconnu de package.json : « bun run inexistant »",
  );
});

test("un fichier de test inexistant est refusé", () => {
  expect(reasons(VALID.replace("rules.test.ts", "fantome.test.ts"))).toContain(
    "fichier de test introuvable : src/modules/tasks/tests/fantome.test.ts",
  );
});

test("une carte sans preuve est refusée", () => {
  const empty = VALID.replace(/\| Critère[\s\S]*?\n\n## Écrans/, "## Écrans");
  expect(reasons(empty)).toContain("aucune preuve dans « ## Preuves »");
});

test("le registre des captures livre ses noms d'écran", () => {
  const source = 'export const screens = [{ name: "accueil" }, { name: "aujourd-hui" }];';
  expect([...screensFromRegistry(source)]).toEqual(["accueil", "aujourd-hui"]);
});
