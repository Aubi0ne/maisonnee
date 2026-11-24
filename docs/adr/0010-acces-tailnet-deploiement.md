# Accès tailnet-only, déploiement Docker Compose derrière Traefik

Comme Mentalow (ADR 0001 de Mentalow) : `maisonnee.fabertools.app` derrière Traefik avec le middleware
`tailscale-only@file`, membres invités au tailnet ; HTTPS natif (exigé par PWA, Web Push et WebAuthn).
Image Docker multi-étapes (`oven/bun`, ARM64, utilisateur non-root), conteneur `maisonnee` sur
`dokploy-network`, données en bind mount `~/data/maisonnee`. Les previews éventuelles s'appellent
`preview-maisonnee-pr<N>` sur `pr-<N>.preview.fabertools.app` avec des données factices uniquement
(purgées à 72 h par le janitor).

Status: accepted
