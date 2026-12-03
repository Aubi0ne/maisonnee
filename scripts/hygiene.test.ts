import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

const repoRoot = join(import.meta.dir, "..");

test("les skills viennent du home, pas d'une copie vendorisée dans le repo", () => {
  expect(existsSync(join(repoRoot, ".claude/skills"))).toBe(false);
});
