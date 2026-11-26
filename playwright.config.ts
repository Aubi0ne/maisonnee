import { defineConfig, devices } from "@playwright/test";

// Serveurs (build + base temporaire + port libre) démarrés par scripts/with-server.ts (`e2e`,
// BASE_URL) ou scripts/shots.ts (`shots`, un par instance : SHOTS_BASE_URLS). Chromium seul
// (préinstallé), au format iPhone 15.
const iPhone = { ...devices["iPhone 15"], browserName: "chromium" as const };

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env["CI"],
  retries: 0,
  reporter: process.env["CI"] ? "github" : "list",
  use: {
    baseURL: process.env["BASE_URL"],
    trace: "off",
    // Fuseau de l'appareil fixé : la valeur proposée par le sélecteur de fuseau reste stable.
    timezoneId: "Europe/Paris",
  },
  projects: [
    { name: "e2e", testMatch: /.*\.spec\.ts$/, use: iPhone },
    { name: "shots", testMatch: /shots\.ts$/, use: iPhone },
  ],
});
