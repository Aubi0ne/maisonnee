# Maisonnée

Gestion des tâches du foyer centrée sur la **charge mentale** : chaque tâche a un owner qui y pense,
la déclenche et la fait — personne n'a plus à rappeler. PWA mobile (iOS/Android), tailnet-only.

- Produit : [`docs/product/spec.md`](docs/product/spec.md) · Langage : [`GLOSSARY.md`](GLOSSARY.md)
- Architecture : [`docs/adr/`](docs/adr) · Design : [`docs/design/DESIGN.md`](docs/design/DESIGN.md)
- Développement piloté par les workflows Archon (`.archon/workflows/`) : voir [`CLAUDE.md`](CLAUDE.md).

## Démarrer

```sh
bun install
cp .env.example .env     # puis ajuster (validé au démarrage)
bun run dev              # API (watch) + Vite sur http://localhost:5173
bun run check            # lint + format + types + tests (comme la CI)
bun run e2e              # build + Playwright sur une base temporaire
```
