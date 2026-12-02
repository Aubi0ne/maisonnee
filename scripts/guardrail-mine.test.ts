import { expect, test } from "bun:test";
import {
  axisCode,
  filePath,
  groupBy,
  mergeFindings,
  parseFindings,
  renderReport,
  repeated,
} from "./lib/guardrail-mine";

const PR = `## Review agentique (2 tour(s))

Blockers résolus : 2 · ouverts : 0
- \`R1-2\` warning · STD-023 · \`src/modules/tasks/lib/web/TodayScreen.tsx:250\` — La sélection est dupliquée.
- \`R1-6\` warning · AC-UI-1 (TaskRow — DESIGN.md, a11y AA) · \`src/web/components/ui/TaskRow.tsx:109\` — L'aria-label masque le contenu.
- \`R2-1\` blocking · AC-4 (Domaine pur) · \`src/modules/tasks/index.ts:188\` — La couverture dérive.
`;

test("les findings d'un corps de PR sont lus", () => {
  const findings = parseFindings(PR);
  expect(findings).toHaveLength(3);
  expect(findings[0]).toMatchObject({
    id: "R1-2",
    severity: "warning",
    axis: "STD-023",
    file: "src/modules/tasks/lib/web/TodayScreen.tsx",
    occurrences: 1,
  });
});

test("axisCode et filePath normalisent l'axe et la ligne", () => {
  expect(axisCode("AC-UI-1 (TaskRow — DESIGN.md, a11y AA)")).toBe("AC-UI-1");
  expect(filePath("src/a.ts:12-18")).toBe("src/a.ts");
  expect(filePath("src/a.ts")).toBe("src/a.ts");
});

test("un finding rejoué entre deux runs totalise ses occurrences", () => {
  const once = parseFindings(PR);
  const merged = mergeFindings([...once, ...once]);
  expect(merged).toHaveLength(3);
  expect(merged[0]?.occurrences).toBe(2);
});

test("les groupes récurrents sortent en tête", () => {
  const findings = parseFindings(
    `${PR}- \`R2-2\` minor · STD-003 · \`src/modules/tasks/lib/web/TodayScreen.tsx:12\` — Helper inutile.`,
  );
  const files = groupBy(findings, (finding) => finding.file);
  expect(files[0]?.key).toBe("src/modules/tasks/lib/web/TodayScreen.tsx");
  expect(repeated(files).map((group) => group.key)).toEqual([
    "src/modules/tasks/lib/web/TodayScreen.tsx",
  ]);
  expect(renderReport(findings)).toContain("Fichiers récurrents");
});
