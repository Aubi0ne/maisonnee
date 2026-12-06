import { expect, test } from "bun:test";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const repoRoot = join(import.meta.dir, "..");
const guard = join(repoRoot, "scripts/agent-guard.sh");

/** Le gate lance `just check` avec `ALLOW_GUARD_CHANGES=1` après la levée humaine : ces canaries
 * doivent prouver le refus sans elle, jamais hériter de la levée. */
const withoutLift = {
  ...process.env,
  AGENT_GUARD_BASE: "HEAD~1",
  ALLOW_GUARD_CHANGES: "",
};

function git(root: string, ...args: string[]): void {
  const proc = Bun.spawnSync(["git", ...args], { cwd: root });
  if (proc.exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} : ${proc.stderr.toString()}`);
  }
}

test("le guard refuse une carte de feature qui perd une preuve", () => {
  const root = mkdtempSync(join(tmpdir(), "guard-proofs-"));
  try {
    mkdirSync(join(root, "scripts"), { recursive: true });
    mkdirSync(join(root, "docs/features"), { recursive: true });
    copyFileSync(guard, join(root, "scripts/agent-guard.sh"));
    chmodSync(join(root, "scripts/agent-guard.sh"), 0o755);

    const card = [
      "# Demo",
      "",
      "## Preuves",
      "",
      "- `bun test src/demo.test.ts` : 1 pass",
      "- `bun run e2e` : 1 pass",
      "",
    ].join("\n");
    writeFileSync(join(root, "docs/features/demo.md"), card);
    git(root, "init", "-q", "-b", "main");
    git(root, "config", "user.email", "test@example.com");
    git(root, "config", "user.name", "Test");
    git(root, "add", ".");
    git(root, "commit", "-qm", "base");

    writeFileSync(
      join(root, "docs/features/demo.md"),
      card.replace("- `bun run e2e` : 1 pass\n", ""),
    );
    git(root, "add", ".");
    git(root, "commit", "-qm", "retire une preuve");

    const proc = Bun.spawnSync(["bash", "scripts/agent-guard.sh"], {
      cwd: root,
      env: withoutLift,
    });
    expect(proc.exitCode).toBe(1);
    expect(proc.stderr.toString()).toContain("preuve retirée d'une carte de feature");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("le guard refuse un test qui perd une assertion", () => {
  const root = mkdtempSync(join(tmpdir(), "guard-assertions-"));
  try {
    mkdirSync(join(root, "scripts"), { recursive: true });
    mkdirSync(join(root, "src"), { recursive: true });
    copyFileSync(guard, join(root, "scripts/agent-guard.sh"));
    chmodSync(join(root, "scripts/agent-guard.sh"), 0o755);

    writeFileSync(
      join(root, "src/example.test.ts"),
      ['test("x", () => {', "  expect(1).toBe(1);", "  expect(2).toBe(2);", "});", ""].join("\n"),
    );
    git(root, "init", "-q", "-b", "main");
    git(root, "config", "user.email", "test@example.com");
    git(root, "config", "user.name", "Test");
    git(root, "add", ".");
    git(root, "commit", "-qm", "base");

    writeFileSync(
      join(root, "src/example.test.ts"),
      ['test("x", () => {', "  expect(1).toBe(1);", "});", ""].join("\n"),
    );
    git(root, "add", ".");
    git(root, "commit", "-qm", "retire une assertion");

    const proc = Bun.spawnSync(["bash", "scripts/agent-guard.sh"], {
      cwd: root,
      env: withoutLift,
    });
    expect(proc.exitCode).toBe(1);
    expect(proc.stderr.toString()).toContain("assertions nettes retirées");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
