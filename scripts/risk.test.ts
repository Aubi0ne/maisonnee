import { expect, test } from "bun:test";
import { autoMergeable, classify, renderBlastRadius } from "./lib/blast-radius";

test("documentation, UI et tests restent à faible rayon", () => {
  const blast = classify(["docs/features/aujourdhui.md", "src/web/components/ui/Card.tsx"]);
  expect(blast.risk).toBe("low");
  expect(blast.reasons).toEqual([]);
});

test("le serveur est un rayon moyen, une migration un rayon haut", () => {
  expect(classify(["src/server/app.ts"]).risk).toBe("medium");
  expect(classify(["drizzle/0005_x.sql"]).risk).toBe("high");
});

test("le risque le plus fort gagne et les raisons sont ordonnées", () => {
  const blast = classify(["docs/features/aujourdhui.md", "src/web/lib/api.ts", "package.json"]);
  expect(blast.risk).toBe("high");
  expect(blast.reasons.map((reason) => reason.risk)).toEqual(["high", "medium"]);
  expect(blast.reasons[0]?.paths).toEqual(["package.json"]);
});

test("seul un faible rayon passe en auto-merge et seulement si le gate l'autorise", () => {
  const low = classify(["docs/features/aujourdhui.md"]);
  const high = classify(["drizzle/0005_x.sql"]);
  expect(autoMergeable(low, "auto")).toBe(true);
  expect(autoMergeable(low, "human")).toBe(false);
  expect(autoMergeable(high, "auto")).toBe(false);
});

test("le rendu nomme le risque et la décision", () => {
  const text = renderBlastRadius(classify(["src/modules/storage/server.ts"]), "auto");
  expect(text).toContain("RISK: high");
  expect(text).toContain("AUTO-MERGE: no");
  expect(text).toContain("stockage");
});
