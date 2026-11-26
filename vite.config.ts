import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const apiPort = process.env["PORT"] ?? "3000";

export default defineConfig({
  plugins: [
    // Le plugin du routeur doit précéder react() (cf. docs/notes/spike-stack-2026-11.md).
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      routesDirectory: "src/web/routes",
      generatedRouteTree: "src/web/routeTree.gen.ts",
    }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  server: {
    proxy: { "/api": `http://localhost:${apiPort}` },
  },
  // PWA dans dist/web ; le serveur est bundlé à côté dans dist/server (cf. script `build`).
  build: { outDir: "dist/web", emptyOutDir: true },
});
