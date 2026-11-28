import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { composeStep } from "./compose";

test("l'étape compose accepte deploy/compose.yaml", async () => {
  const result = await composeStep("deploy/compose.yaml").run();

  expect(result.output).toBe("");
  expect(result.ok).toBe(true);
});

test("l'étape compose échoue sur un compose invalide et le dit", async () => {
  const dir = await mkdtemp(join(tmpdir(), "compose-"));
  try {
    const file = join(dir, "compose.yaml");
    await Bun.write(file, "services:\n  app:\n    ports: not-a-list\n");

    const result = await composeStep(file).run();

    expect(result.ok).toBe(false);
    expect(result.output).not.toBe("");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
