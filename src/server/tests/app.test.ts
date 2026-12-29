import { expect, onTestFinished, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInvitation, createTestApp, signUpAdmin } from "../../testing";

test("GET /api/health répond ok quand la base répond", async () => {
  const t = createTestApp();

  const res = await t.app.request("/api/health");

  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ status: "ok", db: "ok" });
});

test("GET /api/health répond 503 quand la base est indisponible", async () => {
  const t = createTestApp();
  t.storage.close();

  const res = await t.app.request("/api/health");

  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({ status: "error", db: "error" });
});

test("un /api inconnu répond un 404 JSON", async () => {
  const t = createTestApp();

  const res = await t.app.request("/api/nexiste-pas");

  expect(res.status).toBe(404);
  expect(res.headers.get("content-type")).toContain("application/json");
  expect(await res.json()).toEqual({ error: "not_found" });
});

/** Une PWA buildée minimale : le shell, un bundle hashé et le service worker. */
function createWebRoot() {
  const dir = mkdtempSync(join(tmpdir(), "maisonnee-web-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>shell</title>");
  writeFileSync(join(dir, "assets", "index-abc123.js"), "export {};");
  writeFileSync(join(dir, "sw.js"), "self.skipWaiting();");
  return dir;
}

test("un chemin de navigation inconnu retombe sur index.html", async () => {
  const t = createTestApp({ webRoot: createWebRoot() });

  for (const path of ["/", "/taches", "/installer"]) {
    const res = await t.app.request(path);

    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<title>shell</title>");
  }
});

test("un fichier statique présent est servi tel quel", async () => {
  const t = createTestApp({ webRoot: createWebRoot() });

  const res = await t.app.request("/assets/index-abc123.js");

  expect(res.status).toBe(200);
  expect(await res.text()).toBe("export {};");
});

test("un fichier statique introuvable répond 404, jamais index.html", async () => {
  const t = createTestApp({ webRoot: createWebRoot() });

  for (const path of ["/assets/missing.js", "/assets/dossier/absent", "/icon-512.png", "/sw.map"]) {
    const res = await t.app.request(path);

    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("<title>shell</title>");
  }
});

test("le service worker n'est jamais mis en cache par le navigateur", async () => {
  const t = createTestApp({ webRoot: createWebRoot() });

  const res = await t.app.request("/sw.js");

  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-cache");
});

test("un asset hashé est mis en cache sans revalidation", async () => {
  const t = createTestApp({ webRoot: createWebRoot() });

  const res = await t.app.request("/assets/index-abc123.js");

  expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
});

test("un asset introuvable n'est pas mis en cache comme immuable", async () => {
  const t = createTestApp({ webRoot: createWebRoot() });

  const res = await t.app.request("/assets/missing.js");

  expect(res.status).toBe(404);
  expect(res.headers.get("cache-control")).toBeNull();
});

test("le shell est revalidé à chaque navigation", async () => {
  const t = createTestApp({ webRoot: createWebRoot() });

  for (const path of ["/", "/index.html", "/taches"]) {
    const res = await t.app.request(path);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-cache");
  }
});

test("un fichier statique est compressé pour un navigateur qui l'accepte", async () => {
  const t = createTestApp({ webRoot: createWebRoot() });
  const path = "/assets/index-abc123.js";

  const compressed = await t.app.request(path, { headers: { "accept-encoding": "gzip, br" } });
  const plain = await t.app.request(path);

  expect(compressed.headers.get("content-encoding")).toBe("gzip");
  expect(compressed.headers.get("vary")).toContain("Accept-Encoding");
  expect(new TextDecoder().decode(Bun.gunzipSync(await compressed.arrayBuffer()))).toBe(
    "export {};",
  );
  expect(plain.headers.get("content-encoding")).toBeNull();
});

test("GET /api/health expose frozenClock: true uniquement quand l'horloge est figée", async () => {
  const frozen = createTestApp({ frozenClock: true });
  const live = createTestApp({ frozenClock: false });

  const frozenRes = await frozen.app.request("/api/health");
  const liveRes = await live.app.request("/api/health");

  expect(frozenRes.status).toBe(200);
  expect(await frozenRes.json()).toEqual({ status: "ok", db: "ok", frozenClock: true });
  expect(liveRes.status).toBe(200);
  expect(await liveRes.json()).toEqual({ status: "ok", db: "ok" });
});

test("les routes lisent l'instant de l'horloge figée injectée", async () => {
  const t = createTestApp({
    now: Temporal.Instant.from("2026-11-24T17:30:00Z"),
    frozenClock: true,
  });
  const { cookie } = await signUpAdmin(t);

  const health = await t.app.request("/api/health");
  const invite = await createInvitation(t, cookie, "Camille");
  const household = await t.send("/api/household", { cookie });

  expect(await health.json()).toEqual({ status: "ok", db: "ok", frozenClock: true });
  expect(invite.status).toBe(201);
  expect(await invite.json()).toMatchObject({
    invitation: {
      label: "Camille",
      createdAt: "2026-11-24T17:30:00Z",
      expiresAt: "2026-12-01T17:30:00Z",
    },
  });
  expect(await household.json()).toEqual({
    members: [expect.objectContaining({ name: "Alex", joinedOn: "2026-11-24" })],
  });
});
