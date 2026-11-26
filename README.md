# Maisonnée

Gestion des tâches du foyer centrée sur la **charge mentale** : chaque tâche a un owner qui y pense,
la déclenche et la fait — personne n'a plus à rappeler. PWA mobile (iOS/Android), tailnet-only.

- Produit : [`docs/product/spec.md`](docs/product/spec.md) · Langage : [`GLOSSARY.md`](GLOSSARY.md)
- Architecture : [`docs/adr/`](docs/adr) · Design : [`docs/design/DESIGN.md`](docs/design/DESIGN.md)
- Développement piloté par les workflows Archon (`.archon/workflows/`) : voir [`AGENTS.md`](AGENTS.md).

## Démarrer

```sh
bun install
cp .env.example .env     # puis ajuster (validé au démarrage)
bun run dev              # API (watch) + Vite sur http://localhost:5173
bun run check            # lint, format, types, seams, ADR, tests (comme la CI)
bun run e2e              # build + Playwright sur une base temporaire
bun run shots            # captures clair/sombre des écrans de e2e/screens.ts dans $SHOTS_DIR
```

- Écrans capturés : registre `e2e/screens.ts` (une entrée par écran ; instance `demo` ou `empty`).
- Seed démo : `scripts/seed/` (base temporaire ; contenu ajouté dans `content.ts` via les opérations
  du stockage). Outil de dev uniquement : refusé si `NODE_ENV=production`, absent de l'image.

## Image Docker

```sh
docker build --platform linux/arm64 -t maisonnee .
docker run -p 3000:3000 -v ./data:/data -e RP_ID=localhost -e ORIGIN=http://localhost:3000 maisonnee
```
