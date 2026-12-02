// `bun run risk [base]` : classe les fichiers touchés depuis `base` (défaut `origin/main`) et dit si
// le changement peut être auto-mergé quand `harness.json` porte `pr.gate: auto`.
import { readFileSync } from "node:fs";
import { classify, renderBlastRadius } from "./lib/blast-radius";

function gate(): "auto" | "human" {
  try {
    const harness = JSON.parse(readFileSync("harness.json", "utf8")) as {
      pr?: { gate?: string };
    };
    return harness.pr?.gate === "auto" ? "auto" : "human";
  } catch {
    return "human";
  }
}

function changedFiles(base: string): readonly string[] {
  const proc = Bun.spawnSync(["git", "diff", "--name-only", `${base}...HEAD`], {
    stdout: "pipe",
    stderr: "pipe",
  });
  if (proc.exitCode !== 0) {
    throw new Error(`git diff ${base}...HEAD : ${proc.stderr.toString().trim()}`);
  }
  return proc.stdout
    .toString()
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

const requested = process.argv[2] ?? "origin/main";
const remote = requested.includes("/") ? requested : `origin/${requested}`;
const probe = Bun.spawnSync(["git", "rev-parse", "--verify", "--quiet", `${remote}^{commit}`]);
const base = probe.exitCode === 0 ? remote : requested;
console.log(renderBlastRadius(classify(changedFiles(base)), gate()));
