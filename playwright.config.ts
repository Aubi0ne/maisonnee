import { defineConfig, devices } from "@playwright/test";

// Le serveur (build + base temporaire + port libre) est démarré par scripts/with-server.ts,
// qui fournit BASE_URL. Chromium seul (préinstallé), au format iPhone 15.
const iPhone = { ...devices["iPhone 15"], browserName: "chromium" as const };

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: process.env.BASE_URL,
    trace: "off",
  },
  projects: [
    { name: "e2e", testMatch: /.*\.spec\.ts$/, use: iPhone },
    { name: "shots", testMatch: /shots\.ts$/, use: iPhone },
  ],
});
