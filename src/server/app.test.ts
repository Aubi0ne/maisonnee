import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app";
import { openDatabase, type Db } from "./db/client";

const fixedClock = () => Temporal.Instant.from("2026-11-24T08:00:00Z");

let dir: string;
let db: Db;
let sqlite: Database;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "maisonnee-test-"));
  ({ db, sqlite } = openDatabase(join(dir, "test.db")));
});

afterEach(() => {
  sqlite.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("GET /api/health", () => {
  test("répond ok quand la base répond", async () => {
    const app = createApp({ db, clock: fixedClock });

    const res = await app.request("/api/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", db: "ok" });
  });

  test("répond 503 quand la base est indisponible", async () => {
    const app = createApp({ db, clock: fixedClock });
    sqlite.close();

    const res = await app.request("/api/health");

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error", db: "error" });
  });
});

describe("/api inconnu", () => {
  test("répond un 404 JSON", async () => {
    const app = createApp({ db, clock: fixedClock });

    const res = await app.request("/api/nexiste-pas");

    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ error: "not_found" });
  });
});
