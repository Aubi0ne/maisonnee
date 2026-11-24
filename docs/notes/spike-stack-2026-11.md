# Spike de la stack (2026-11-24, Bun 1.4.0 arm64)

Validé par un vrai programme sous Bun (pas de supposition) — à reprendre tel quel au scaffold.

## Versions vérifiées
| Paquet | Version | Note |
|---|---|---|
| bun | 1.4.0 | `Temporal` est **natif** dans Bun 1.4 (JSC) ; garder `temporal-polyfill` côté web |
| typescript | 7.0.2 | `bunx tsc -p .` (natif Go) : typecheck en ~0,5 s |
| hono | 4.13.21 | `app.request()` pour les tests ; `hc<AppType>` typé OK |
| zod | 4.6.7 | `z.int()` etc. |
| drizzle-orm / drizzle-kit | 0.45.4 / 0.31.11 | `drizzle({ client: new Database(path) })` depuis `drizzle-orm/bun-sqlite` ; `drizzle-kit generate` OK |
| web-push | 4.0.0 | **ESM sans export par défaut** : `import * as webpush from "web-push"` ; types via `@types/web-push` (OK sous TS 7) ; chiffrement aes128gcm OK sous Bun |
| @simplewebauthn/server / browser | 14.1.0 / 14.0.0 | `generateRegistrationOptions` OK sous Bun |
| temporal-polyfill | 1.0.8 | |
| react / react-dom / @types/react | 19.3.1 | |
| vite | 8.3.8 | lancer avec `bunx --bun vite` |
| @vitejs/plugin-react | 6.3.0 | React Compiler : `babel({ presets: [reactCompilerPreset()] })` avec `@rolldown/plugin-babel` 0.3.1 + `babel-plugin-react-compiler` 1.0.0 (vérifié : `memo_cache_sentinel` dans le bundle) |
| @tanstack/react-router / router-plugin | 1.170.46 / 1.169.0 | plugin **avant** `react()` ; `autoCodeSplitting: true` |
| @tanstack/react-query | 5.108.4 | + `@tanstack/react-query-persist-client` / `query-async-storage-persister` 5.108.4, `idb-keyval` 6.3.0 |
| tailwindcss / @tailwindcss/vite | 4.3.5 | `@import "tailwindcss"; @theme inline { … }` |
| vite-plugin-pwa | 2.0.0 | `strategies: "injectManifest"`, SW en TS (`workbox-precaching` 7.4.1) : build OK |
| motion | 14.14.0 | **lourd** (~45 ko gz) : utiliser `LazyMotion` + `m.*` + `domAnimation` pour tenir le budget JS |
| fast-check | 4.11.0 | tests de propriétés du domaine |
| @playwright/test | 1.65.1 | navigateurs dans `~/.cache/ms-playwright` (`bunx playwright install chromium`) ; toujours `--trace off` |
| oxlint / oxfmt | 1.95.0 / 0.80.0 | |

## Contraintes VPS
- RAM 8 Go déjà chargée (~4,8 Go utilisés) : garder la limite WIP agents à 1, pas de `vite dev` qui traîne.
- Aucun SMTP : pas de flux e-mail (cf. ADR 0004).

## E2E et passkeys
- Chromium (headless shell v1255) pour `@playwright/test` 1.65.1 est déjà dans `~/.cache/ms-playwright`.
- Passkeys testables en E2E : session CDP `WebAuthn.enable` + `WebAuthn.addVirtualAuthenticator`
  (`ctap2`, `internal`, `hasResidentKey`, `hasUserVerification`, `isUserVerified`,
  `automaticPresenceSimulation`) puis `navigator.credentials.create` sur `http://localhost` → OK
  (rpID `localhost` en test, `maisonnee.fabertools.app` en prod, via variable d'environnement).
