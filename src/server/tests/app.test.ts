import { expect, test } from "bun:test";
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
