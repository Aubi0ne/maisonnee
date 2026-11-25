import { expect, test } from "bun:test";
import { createTempDatabase } from "./index";

test("refuse de tourner si NODE_ENV=production, sans rien seeder", async () => {
  let seeded = false;

  const run = createTempDatabase({
    instance: "demo",
    env: { NODE_ENV: "production" },
    seeders: [() => void (seeded = true)],
  });

  await expect(run).rejects.toThrow("Le seed démo refuse de tourner en production");
  expect(seeded).toBe(false);
});
