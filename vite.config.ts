import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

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
    // Service worker en TS (src/web/lib/sw.ts), enregistré à la main et en prod seulement
    // (src/web/lib/serviceWorker.ts). Précache = le shell : index.html, JS, CSS et icônes.
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src/web/lib",
      filename: "sw.ts",
      injectRegister: false,
      manifest: {
        name: "Maisonnée",
        short_name: "Maisonnée",
        description: "Les tâches du foyer, sans en porter la charge à deux.",
        lang: "fr",
        start_url: "/",
        scope: "/",
        display: "standalone",
        // Tokens clairs (docs/design/tokens.css : --bg) ; le mode sombre est géré par l'app.
        theme_color: "#f5f4f1",
        background_color: "#f5f4f1",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          {
            src: "/icon-512-maskable.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      injectManifest: {
        globPatterns: ["index.html", "assets/*.{js,css}", "*.{png,svg}"],
      },
    }),
  ],
  server: {
    proxy: { "/api": `http://localhost:${apiPort}` },
  },
  // PWA dans dist/web ; le serveur est bundlé à côté dans dist/server (cf. script `build`).
  build: { outDir: "dist/web", emptyOutDir: true },
});
