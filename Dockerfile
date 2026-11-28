# syntax=docker/dockerfile:1
# Image de prod (ADR 0010) : `docker build --platform linux/arm64 .`
# Étape 1 : build complet (devDependencies) → dist/web (PWA, Vite) + dist/server (serveur bundlé
# par Bun, dépendances de prod incluses). Étape 2 : seulement dist/ et drizzle/, utilisateur non-root.
# Le seed démo (scripts/) n'entre même pas dans le contexte de build (.dockerignore).

FROM oven/bun:1.4 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts
COPY index.html vite.config.ts tsconfig.json ./
COPY public ./public
COPY docs/design/tokens.css ./docs/design/tokens.css
COPY src ./src
RUN bun run build

FROM oven/bun:1.4-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    DATABASE_PATH=/data/maisonnee.db
# RP_ID et ORIGIN (obligatoires en production) sont fournis au lancement (deploy/compose.yaml, T9).
COPY --from=build /app/dist ./dist
COPY drizzle ./drizzle
RUN mkdir -p /data && chown bun:bun /data
USER bun
EXPOSE 3000
VOLUME /data
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=1s --retries=3 \
  CMD ["bun", "-e", "const r = await fetch(`http://127.0.0.1:${process.env.PORT}/api/health`); process.exit(r.ok ? 0 : 1)"]
CMD ["bun", "dist/server/main.js"]
