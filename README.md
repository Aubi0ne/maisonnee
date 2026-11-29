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
- Commande opérateur : `scripts/recovery.ts` (`bun run recovery "<nom>"`), seul script inclus dans l'image.

## Image Docker

```sh
docker build --platform linux/arm64 -t maisonnee .
docker run -p 3000:3000 -v ./data:/data -e RP_ID=localhost -e ORIGIN=http://localhost:3000 maisonnee
```

## Mise en ligne

Déploiement de prod (ADR 0010) : `maisonnee.fabertools.app`, tailnet-only, derrière Traefik. Le
conteneur `maisonnee` rejoint `dokploy-network` ; son port n'est pas publié sur l'hôte. Tout se fait
sur le VPS, à la main, avec [`deploy/compose.yaml`](deploy/compose.yaml).

### Prérequis

- **DNS et tailnet** : `maisonnee.fabertools.app` résout vers le VPS (comme les autres applications
  du domaine), le middleware Traefik `tailscale-only@file` existe, et les membres du foyer sont
  invités au tailnet. HTTPS est obligatoire (PWA, Web Push, passkeys).
- **Données** : le dossier `~/data/maisonnee` doit exister et appartenir à l'utilisateur non-root de
  l'image (UID/GID 1000, `bun`), sinon la base ne peut pas être créée :

  ```sh
  mkdir -p ~/data/maisonnee
  sudo chown 1000:1000 ~/data/maisonnee
  ```

- Le réseau externe `dokploy-network` existe déjà (Dokploy).

### Premier démarrage

Depuis la racine du dépôt, sur le VPS :

```sh
docker compose -f deploy/compose.yaml config   # valide le fichier (aussi lancée par `bun run check`, donc en CI)
docker compose -f deploy/compose.yaml build
docker compose -f deploy/compose.yaml up -d
```

Vérifier que le conteneur est sain, puis que l'API répond :

```sh
docker compose -f deploy/compose.yaml ps       # STATUS : healthy
curl -fsS https://maisonnee.fabertools.app/api/health   # depuis un appareil du tailnet
```

L'instance est vide : ouvrir `https://maisonnee.fabertools.app/creer-foyer` depuis un appareil du
tailnet pour créer le foyer et le premier compte (passkey).

### Mise à jour

```sh
git pull
docker compose -f deploy/compose.yaml build
docker compose -f deploy/compose.yaml up -d    # recrée le conteneur ; les migrations passent au démarrage
```

Les données restent dans `~/data/maisonnee`. En cas de souci, `docker logs maisonnee`.

### Récupération d'accès

Un membre a perdu ses appareils : un admin ouvre sa fiche (Foyer) et génère un **lien de
récupération** (usage unique, 24 h, qui remplace le précédent). Si plus aucun admin n'a accès, la
commande opérateur sur le serveur est le seul recours (ADR 0011) ; elle lit `DATABASE_PATH` et
`ORIGIN` (déjà définis dans le conteneur) et affiche le lien :

```sh
docker exec maisonnee bun run recovery "Alex"
```

Le nom est cherché parmi les membres actifs, sans tenir compte de la casse ; s'il est introuvable, la
commande échoue avec un message. En développement : `bun run recovery "Alex"`.

### À la charge de l'humain

Ces points se font sur le VPS, hors de ce dépôt :

- ajouter `~/data/maisonnee` au backup quotidien ;
- mettre à jour `~/docs/SYSTEM.md` (conteneur, domaine, volume).
