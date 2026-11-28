import { expect, onTestFinished, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestApp } from "../../testing";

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
