import { expect, test } from "bun:test";

// Le compose de prod (ADR 0010, `deploy/compose.yaml`) est un contrat avec le VPS : on en lit la
// structure telle que Compose la voit, sans jamais lancer de conteneur.
const composeUrl = new URL("../deploy/compose.yaml", import.meta.url);

type Service = {
  container_name?: string;
  build?: { context?: string; dockerfile?: string } | string;
  restart?: string;
  environment?: Record<string, string | number>;
  volumes?: string[];
  networks?: string[];
  ports?: unknown;
  expose?: unknown;
  labels?: string[];
  healthcheck?: { test?: unknown };
};
type Compose = {
  services: Record<string, Service>;
  networks?: Record<string, { external?: boolean; name?: string } | null>;
};

async function loadCompose(): Promise<{ compose: Compose; raw: string }> {
  const raw = await Bun.file(composeUrl).text();
  return { compose: Bun.YAML.parse(raw) as Compose, raw };
}

async function loadService(): Promise<Service> {
  const { compose } = await loadCompose();
  const service = compose.services["maisonnee"];
  if (!service) throw new Error("service maisonnee absent de deploy/compose.yaml");
  return service;
}

function labelsOf(service: Service): Map<string, string> {
  return new Map(
    (service.labels ?? []).map((label) => {
      const at = label.indexOf("=");
      return [label.slice(0, at), label.slice(at + 1)] as const;
    }),
  );
}

test("le service maisonnee se construit depuis le Dockerfile et redémarre sauf arrêt manuel", async () => {
  const service = await loadService();

  expect(service.container_name).toBe("maisonnee");
  expect(service.restart).toBe("unless-stopped");
  const build = service.build;
  const context = typeof build === "string" ? build : build?.context;
  expect(context).toBe("..");
});

test("l'environnement de production fixe le domaine WebAuthn, l'origine et la base sous /data", async () => {
  const { environment } = await loadService();

  expect(environment?.["NODE_ENV"]).toBe("production");
  expect(environment?.["RP_ID"]).toBe("maisonnee.fabertools.app");
  expect(environment?.["ORIGIN"]).toBe("https://maisonnee.fabertools.app");
  expect(String(environment?.["DATABASE_PATH"]).startsWith("/data/")).toBe(true);
  expect(Number(environment?.["PORT"])).toBeGreaterThan(0);
});

test("les données sont un bind mount de ~/data/maisonnee sur /data", async () => {
  const service = await loadService();

  expect(service.volumes).toEqual(["${HOME}/data/maisonnee:/data"]);
});

test("le conteneur rejoint dokploy-network, réseau externe, sans publier de port ni monter docker.sock", async () => {
  const { compose, raw } = await loadCompose();
  const service = await loadService();

  expect(service.networks).toEqual(["dokploy-network"]);
  expect(compose.networks?.["dokploy-network"]?.external).toBe(true);
  expect(service.ports).toBeUndefined();
  expect(raw).not.toContain("docker.sock");
});

test("les labels Traefik routent le domaine en HTTPS derrière tailscale-only vers le port interne", async () => {
  const service = await loadService();
  const labels = labelsOf(service);
  const port = String(service.environment?.["PORT"]);
  const router = "traefik.http.routers.maisonnee";

  expect(labels.get("traefik.enable")).toBe("true");
  expect(labels.get("traefik.docker.network")).toBe("dokploy-network");
  expect(labels.get(`${router}.rule`)).toBe("Host(`maisonnee.fabertools.app`)");
  expect(labels.get(`${router}.entrypoints`)).toBe("websecure");
  expect(labels.get(`${router}.tls`)).toBe("true");
  expect(labels.get(`${router}.middlewares`)).toBe("tailscale-only@file");
  expect(labels.get("traefik.http.services.maisonnee.loadbalancer.server.port")).toBe(port);
});

test("le healthcheck interroge /api/health", async () => {
  const { healthcheck } = await loadService();

  expect(JSON.stringify(healthcheck?.test)).toContain("/api/health");
});
