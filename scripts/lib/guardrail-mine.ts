// Mine des findings de review (poteto 06 : « every repeated correction becomes a hard rule »).
// Pur : lit le markdown des PR (section « ## Review agentique »), déduplique les findings rejoués
// entre deux runs, et regroupe par fichier et par axe. Le CLI écrit le rapport ; c'est un humain ou
// un agent qui propose la règle et son canary.

export type Severity = "blocking" | "warning" | "nit";

export type Finding = {
  readonly id: string;
  readonly severity: Severity;
  readonly axis: string;
  readonly file: string;
  readonly line: string;
  readonly description: string;
  readonly occurrences: number;
};

export type Group = { readonly key: string; readonly findings: readonly Finding[] };

const FINDING =
  /^-\s+`([^`]+)`\s+(blocking|warning|nit|minor)\s+·\s+(.+?)\s+·\s+`([^`]+)`\s+—\s+(.+)$/;
const SEVERITIES: readonly Severity[] = ["blocking", "warning", "nit"];

/** « STD-023 » depuis « STD-023 » ou « AC-UI-1 (TaskRow — DESIGN.md…) ». */
export function axisCode(axis: string): string {
  return axis.split(/\s+/)[0] ?? axis;
}

/** Chemin sans `:ligne` (ou `:12-18`). */
export function filePath(location: string): string {
  return location.replace(/:\d+(?:-\d+)?$/, "");
}

export function parseFindings(markdown: string): readonly Finding[] {
  const findings: Finding[] = [];
  for (const line of markdown.split("\n")) {
    const match = FINDING.exec(line.trim());
    const [, id, severity, axis, location, description] = match ?? [];
    if (!id || !severity || !axis || !location || !description) continue;
    findings.push({
      id,
      severity: severity === "minor" ? "nit" : (severity as Severity),
      axis,
      file: filePath(location),
      line: location,
      description,
      occurrences: 1,
    });
  }
  return findings;
}

function dedupeKey(finding: Finding): string {
  return `${finding.severity}|${finding.axis}|${finding.file}|${finding.description}`;
}

/** Fusionne les findings de plusieurs runs : un même finding rejoué totalise ses occurrences. */
export function mergeFindings(findings: readonly Finding[]): readonly Finding[] {
  const merged = new Map<string, Finding>();
  for (const finding of findings) {
    const key = dedupeKey(finding);
    const previous = merged.get(key);
    merged.set(key, previous ? { ...previous, occurrences: previous.occurrences + 1 } : finding);
  }
  return [...merged.values()];
}

export function groupBy(
  findings: readonly Finding[],
  key: (finding: Finding) => string,
): readonly Group[] {
  const groups = new Map<string, Finding[]>();
  for (const finding of findings) {
    const value = key(finding);
    const existing = groups.get(value);
    if (existing) existing.push(finding);
    else groups.set(value, [finding]);
  }
  return [...groups.entries()]
    .map(([value, items]) => ({ key: value, findings: items }))
    .toSorted((a, b) => b.findings.length - a.findings.length || a.key.localeCompare(b.key));
}

/** Groupes qui reviennent (au moins `min` findings) — les candidats à une règle dure. */
export function repeated(groups: readonly Group[], min = 2): readonly Group[] {
  return groups.filter((group) => group.findings.length >= min);
}

function severityCounts(findings: readonly Finding[]): string {
  return SEVERITIES.map((severity) => {
    const count = findings.filter((finding) => finding.severity === severity).length;
    return `${count} ${severity}`;
  }).join(", ");
}

function table(groups: readonly Group[]): string[] {
  return [
    "| Fichier | Findings | Sévérités | Axes |",
    "| --- | --- | --- | --- |",
    ...groups.map(
      (group) =>
        `| \`${group.key}\` | ${group.findings.length} | ${severityCounts(group.findings)} | ${[
          ...new Set(group.findings.map((finding) => axisCode(finding.axis))),
        ].join(", ")} |`,
    ),
  ];
}

function describeGroup(group: Group): readonly string[] {
  const lines = [`### \`${group.key}\``, ""];
  for (const finding of group.findings) {
    lines.push(
      `- [${finding.severity}] ${axisCode(finding.axis)} — ${finding.description} (\`${finding.line}\`, ${finding.occurrences}×)`,
    );
  }
  lines.push("");
  return lines;
}

export function renderReport(findings: readonly Finding[]): string {
  const files = groupBy(findings, (finding) => finding.file);
  const axes = groupBy(findings, (finding) => axisCode(finding.axis));
  const hotFiles = repeated(files);
  const hotAxes = repeated(axes);

  return [
    `# Guardrail mining — ${findings.length} finding(s)`,
    "",
    `${severityCounts(findings)}.`,
    "",
    "## Fichiers récurrents",
    "",
    ...(hotFiles.length > 0 ? table(hotFiles) : ["Aucun fichier ne revient deux fois."]),
    "",
    "## Axes récurrents",
    "",
    ...(hotAxes.length > 0
      ? hotAxes.map(
          (group) =>
            `- \`${group.key}\` (${group.findings.length}) : ${group.findings.length} finding(s)`,
        )
      : ["Aucun axe ne revient deux fois."]),
    "",
    "## Tous les findings",
    "",
    ...files.flatMap(describeGroup),
    "## Où monter l'échelle",
    "",
    "Pour chaque motif ci-dessus : rendre l'erreur impossible (structure/type), sinon la faire",
    "échouer en CI (lint, seam, test), et **dans le même changement** ajouter un canary et corriger",
    "les instances existantes. Une règle qui reste en review humaine reviendra (docs/architecture-contract.md §6).",
  ].join("\n");
}
