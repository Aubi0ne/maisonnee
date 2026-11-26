// Frontières vérifiées (ADR 0012) : `bun run seams`, lancé par `check` et le pre-commit.
// Chaque règle encode une décision ; la changer = un ADR. Les canaries (scripts/canaries/)
// prouvent que chacune mord encore.
//
// Vocabulaire des chemins :
//   module      src/modules/<nom>/
//   entrées     index.ts (TS pur partagé), server.ts (serveur), web.ts(x) (navigateur)
//   côté pur    index.ts + lib/ hors lib/server/ et lib/web/
//   côté serveur  src/server/ + server.ts + lib/server/
//   côté web    src/web/ + web.ts(x) + lib/web/

const ENTRY = "^src/modules/[^/]+/(index|server|web)\\.tsx?$";
const PURE = "^src/modules/[^/]+/(index\\.ts$|lib/(?!server/|web/))";
const SERVER = [
  "^src/server/",
  "^src/modules/[^/]+/server\\.ts$",
  "^src/modules/[^/]+/lib/server/",
];
const WEB = ["^src/web/", "^src/modules/[^/]+/web\\.tsx?$", "^src/modules/[^/]+/lib/web/"];
const TESTS = "(^|/)tests/";

const UI_LIBS = "@base-ui|@base-ui-components|motion|framer-motion";
const PLATFORM_LIBS = `hono|drizzle-orm|react|react-dom|@tanstack|web-push|@simplewebauthn|${UI_LIBS}`;
/** Un paquet, installé (chemin résolu) ou pas encore (nom nu, introuvable). */
const pkg = (names) => [`node_modules/(${names})/`, `^(${names})(/|$)`];

/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
  forbidden: [
    // --- Forme du code ---
    {
      name: "src-layout",
      comment:
        "src/ ne contient que modules/, server/, web/ et testing/ : pas de dossier par couche (ADR 0012).",
      severity: "error",
      from: { path: "^src/(?!(modules|server|web|testing)/)" },
      to: {},
    },
    {
      name: "web-layout",
      comment:
        "src/web/ = main.tsx, routes/ minces, design system components/ui/, lib/, styles/ : un écran de domaine vit dans src/modules/<domaine>/web.tsx (ADR 0012).",
      severity: "error",
      from: {
        path: "^src/web/",
        pathNot: "^src/web/(main\\.tsx$|routes/|components/ui/|lib/|styles/)",
      },
      to: {},
    },
    {
      name: "server-layout",
      comment:
        "src/server/ = main.ts, app.ts (composition), config.ts et leurs tests : la logique d'un domaine vit dans src/modules/<domaine>/server.ts (ADR 0012).",
      severity: "error",
      from: { path: "^src/server/", pathNot: "^src/server/((main|app|config)\\.ts$|tests/)" },
      to: {},
    },
    {
      name: "tests-in-tests-folders",
      comment: "Un fichier de test vit dans un dossier tests/ (privé à son module).",
      severity: "error",
      from: { path: "^src/.*\\.test\\.tsx?$", pathNot: TESTS },
      to: {},
    },
    {
      name: "no-circular",
      comment: "Pas de cycle d'imports à l'exécution (un cycle de types seuls est toléré).",
      severity: "error",
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ["type-only"] } },
    },

    // --- Modules profonds : seules les entrées sont publiques ---
    {
      name: "entry-points-only-across-modules",
      comment:
        "Un module n'importe d'un autre module que index.ts, server.ts ou web.ts(x) : lib/ et tests/ sont privés.",
      severity: "error",
      from: { path: "^src/modules/([^/]+)/" },
      to: { path: "^src/modules/[^/]+/", pathNot: ["^src/modules/$1/", ENTRY] },
    },
    {
      name: "entry-points-only-from-outside",
      comment:
        "Hors des modules (src/server, src/web, scripts, e2e…), on n'importe que les entrées d'un module.",
      severity: "error",
      from: { pathNot: "^src/modules/" },
      to: { path: "^src/modules/", pathNot: ENTRY },
    },
    {
      name: "tests-through-entry-points",
      comment:
        "Un test passe par les entrées de son module (pas par lib/) : il doit survivre aux refactorings.",
      severity: "error",
      from: { path: "^src/modules/([^/]+)/tests/" },
      to: {
        path: "^src/modules/$1/",
        pathNot: ["^src/modules/$1/(index|server|web)\\.tsx?$", "^src/modules/$1/tests/"],
      },
    },
    {
      name: "tests-folder-is-private",
      comment: "Seuls les tests de ce dossier importent ses fichiers (fixtures comprises).",
      severity: "error",
      from: { path: "^(src/.+?)/tests/" },
      to: { path: TESTS, pathNot: "^$1/tests/" },
    },
    {
      name: "tests-folder-is-private-from-code",
      comment: "Le code de production n'importe jamais un dossier tests/.",
      severity: "error",
      from: { pathNot: TESTS },
      to: { path: TESTS },
    },
    {
      name: "testing-only-from-tests",
      comment: "src/testing (fabriques de test) n'est importé que depuis un dossier tests/.",
      severity: "error",
      from: { pathNot: [TESTS, "^src/testing/"] },
      to: { path: "^src/testing/" },
    },
    {
      name: "app-never-imports-tooling",
      comment: "src/ n'importe jamais scripts/ (seed démo, outillage) ni e2e/.",
      severity: "error",
      from: { path: "^src/" },
      to: { path: "^(scripts|e2e)/" },
    },

    // --- Trois mondes : pur, serveur, web ---
    {
      name: "pure-never-imports-server-or-web",
      comment: "index.ts et lib/ (hors server/, web/) sont partagés serveur + web : TS pur.",
      severity: "error",
      from: { path: PURE },
      to: { path: [...SERVER, ...WEB] },
    },
    {
      name: "pure-has-no-io",
      comment:
        "Le côté pur n'importe ni Hono, ni Drizzle, ni React, ni aucune lib d'I/O (horloge en paramètre).",
      severity: "error",
      from: { path: PURE },
      to: { path: pkg(PLATFORM_LIBS) },
    },
    {
      name: "pure-has-no-builtins",
      comment: "Le côté pur n'importe aucun module natif (fs, path, crypto…).",
      severity: "error",
      from: { path: PURE },
      to: { dependencyTypes: ["core"] },
    },
    {
      name: "web-never-imports-server",
      comment:
        "Le navigateur n'importe jamais de code serveur ; seul `import type` (AppType) traverse la frontière.",
      severity: "error",
      from: { path: WEB },
      to: { path: SERVER, dependencyTypesNot: ["type-only"] },
    },
    {
      name: "web-has-no-builtins",
      comment: "Le navigateur n'importe ni bun:*, ni node:*.",
      severity: "error",
      from: { path: WEB },
      to: { dependencyTypes: ["core"] },
    },
    {
      name: "server-never-imports-web",
      comment: "Le serveur n'importe jamais de code navigateur (React, composants, hooks).",
      severity: "error",
      from: { path: SERVER },
      to: { path: [...WEB, ...pkg("react|react-dom|@tanstack|" + UI_LIBS)] },
    },

    // --- Un seul propriétaire par lib ---
    {
      name: "sqlite-only-in-storage",
      comment:
        "Seul le module storage parle SQL (bun:sqlite, drizzle-orm) : les autres appellent ses opérations.",
      severity: "error",
      from: { pathNot: ["^src/modules/storage/", "^drizzle\\.config\\.ts$"] },
      to: { path: ["^bun:sqlite$", "node_modules/drizzle-orm/"] },
    },
    {
      name: "rpc-client-only-in-api",
      comment: "Seul src/web/lib/api.ts crée le client `hc<AppType>` (hono/client).",
      severity: "error",
      from: { pathNot: "^src/web/lib/api\\.ts$" },
      to: { path: "node_modules/hono/dist/(types/|cjs/)?client/" },
    },
    {
      name: "ui-libs-only-in-design-system",
      comment:
        "Seul src/web/components/ui/ importe Base UI et Motion : le reste utilise ses composants.",
      severity: "error",
      from: { pathNot: "^src/web/components/ui/" },
      to: { path: pkg(UI_LIBS) },
    },

    // --- Hygiène des dépendances ---
    {
      name: "not-to-unresolvable",
      comment: "Import introuvable (faute de frappe ou paquet absent).",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: "no-non-package-json",
      comment: "Toute dépendance importée est déclarée dans package.json.",
      severity: "error",
      from: {},
      to: { dependencyTypes: ["npm-no-pkg", "npm-unknown"] },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: ["^src/web/routeTree\\.gen\\.ts$", "^dist/"] },
    parser: "swc",
    builtInModules: {
      add: ["bun", "bun:sqlite", "bun:test", "bun:ffi", "bun:jsc"],
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      mainFields: ["module", "main", "types", "typings"],
      extensions: [".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".d.ts"],
    },
    skipAnalysisNotInRules: true,
  },
};
