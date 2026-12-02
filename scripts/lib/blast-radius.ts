// Blast radius d'un changement (Pocock : « Merge Danger », poteto : n'auto-merge que ce qui est
// réversible). Pur : classe les chemins touchés en high / medium / low et explique pourquoi. La CI
// ne décide pas à la place de l'humain ; elle rend le risque visible et autorise l'auto-merge des
// seuls changements à faible rayon.

export type Risk = "low" | "medium" | "high";

export type Reason = {
  readonly rule: string;
  readonly paths: readonly string[];
  readonly risk: Risk;
};

export type BlastRadius = {
  readonly risk: Risk;
  readonly reasons: readonly Reason[];
  readonly files: readonly string[];
};

type Rule = { readonly risk: Risk; readonly label: string; readonly pattern: RegExp };

/** Du plus fort au plus faible : le premier motif qui matche un chemin fixe son étage. */
const RULES: readonly Rule[] = [
  // One-way doors : données, schéma, production, secrets, dépendances, gate lui-même.
  { risk: "high", label: "schéma ou migration", pattern: /^drizzle\// },
  { risk: "high", label: "stockage (seul écrivain SQL)", pattern: /^src\/modules\/storage\// },
  {
    risk: "high",
    label: "déploiement ou production",
    pattern: /^(deploy\/|Dockerfile|\.dockerignore)/,
  },
  { risk: "high", label: "dépendances", pattern: /^(package\.json|bun\.lock)$/ },
  {
    risk: "high",
    label: "CI ou pipeline",
    pattern: /^(\.github\/workflows\/|\.gitlab-ci\.yml|\.archon\/)/,
  },
  {
    risk: "high",
    label: "garde-fous ou gate",
    pattern:
      /^(\.dependency-cruiser\.cjs|\.oxlintrc\.json|scripts\/(check|pre-commit|agent-guard)\.ts?|scripts\/canaries\/|\.githooks\/)/,
  },
  { risk: "high", label: "secrets ou configuration", pattern: /^(\.env|src\/server\/config\.ts$)/ },
  {
    risk: "high",
    label: "authentification ou identité",
    pattern: /^src\/modules\/(auth|invitation|recovery)\//,
  },

  // Deux-way doors coûteuses : serveur, contrat RPC, registre des preuves.
  {
    risk: "medium",
    label: "serveur",
    pattern: /^(src\/server\/|src\/modules\/[^/]+\/(server\.ts|lib\/server\/))/,
  },
  { risk: "medium", label: "contrat RPC", pattern: /^src\/web\/lib\/api\.ts$/ },
  {
    risk: "medium",
    label: "preuves ou seed",
    pattern: /^(e2e\/|scripts\/(seed|shots|with-server)\b)/,
  },
  { risk: "medium", label: "outillage", pattern: /^scripts\// },
  {
    risk: "medium",
    label: "shell HTML ou PWA",
    pattern: /^(index\.html|public\/|src\/web\/main\.tsx$)/,
  },
];

const ORDER: Record<Risk, number> = { high: 3, medium: 2, low: 1 };

export function classify(files: readonly string[]): BlastRadius {
  const reasons = new Map<string, { risk: Risk; paths: string[] }>();
  for (const file of files) {
    const rule = RULES.find((candidate) => candidate.pattern.test(file));
    if (!rule) continue;
    const entry = reasons.get(rule.label) ?? { risk: rule.risk, paths: [] };
    entry.paths.push(file);
    reasons.set(rule.label, entry);
  }
  const risk = [...reasons.values()].reduce<Risk>(
    (worst, reason) => (ORDER[reason.risk] > ORDER[worst] ? reason.risk : worst),
    "low",
  );
  const sorted = [...reasons.entries()]
    .map(([rule, reason]) => ({ rule, paths: reason.paths, risk: reason.risk }))
    .toSorted((a, b) => ORDER[b.risk] - ORDER[a.risk] || a.rule.localeCompare(b.rule));
  return { risk, reasons: sorted, files };
}

export function autoMergeable(blast: BlastRadius, gate: "auto" | "human"): boolean {
  return gate === "auto" && blast.risk === "low";
}

export function renderBlastRadius(blast: BlastRadius, gate: "auto" | "human"): string {
  const lines = [`RISK: ${blast.risk}`, `AUTO-MERGE: ${autoMergeable(blast, gate) ? "yes" : "no"}`];
  if (blast.reasons.length === 0) {
    lines.push("Raisons : aucun chemin à risque (documentation, UI, tests).");
  } else {
    lines.push("Raisons :");
    for (const reason of blast.reasons) {
      lines.push(`- ${reason.risk} — ${reason.rule} : ${reason.paths.join(", ")}`);
    }
  }
  return lines.join("\n");
}
