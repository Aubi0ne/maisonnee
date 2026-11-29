import { expect, test } from "bun:test";
import { loadConfig } from "../config";

const PROD_BASE = {
  NODE_ENV: "production",
  DATABASE_PATH: "/data/maisonnee.db",
  RP_ID: "maisonnee.fabertools.app",
  ORIGIN: "https://maisonnee.fabertools.app",
};

test("loadConfig : sans FROZEN_NOW, frozenNow vaut undefined en development et en production", () => {
  const dev = loadConfig({});
  const prod = loadConfig(PROD_BASE);

  expect(dev.frozenNow).toBeUndefined();
  expect(prod.frozenNow).toBeUndefined();
});

test("loadConfig : accepte FROZEN_NOW ISO 8601 valide avec RP_ID=localhost en development et en production", () => {
  const devUtc = loadConfig({
    NODE_ENV: "development",
    RP_ID: "localhost",
    FROZEN_NOW: "2026-11-24T17:30:00Z",
  });
  const devOffset = loadConfig({
    NODE_ENV: "development",
    RP_ID: "localhost",
    FROZEN_NOW: "2026-11-24T18:30:00+01:00",
  });
  const prod = loadConfig({
    ...PROD_BASE,
    RP_ID: "localhost",
    ORIGIN: "http://localhost:3000",
    FROZEN_NOW: "2026-11-24T17:30:00Z",
  });

  expect(devUtc.frozenNow?.toString()).toBe("2026-11-24T17:30:00Z");
  expect(devOffset.frozenNow?.toString()).toBe("2026-11-24T17:30:00Z");
  expect(prod.frozenNow?.toString()).toBe("2026-11-24T17:30:00Z");
});

test("loadConfig : rejette un FROZEN_NOW au format invalide avec une erreur lisible", () => {
  for (const invalid of ["", "pas-un-instant", "2026-11-24", "2026-11-24T17:30:00"]) {
    expect(() =>
      loadConfig({
        NODE_ENV: "development",
        RP_ID: "localhost",
        FROZEN_NOW: invalid,
      }),
    ).toThrow(/FROZEN_NOW/);
  }
});

function expectFrozenForbidden(env: Record<string, string | undefined>) {
  const run = () => loadConfig(env);
  expect(run).toThrow(/FROZEN_NOW/);
  expect(run).toThrow(/localhost/);
}

test("loadConfig : refuse systématiquement FROZEN_NOW quand RP_ID n'est pas exactement localhost", () => {
  expectFrozenForbidden({
    ...PROD_BASE,
    FROZEN_NOW: "2026-11-24T17:30:00Z",
  });

  for (const rpId of [
    "maisonnee.fabertools.app",
    "LOCALHOST",
    "sub.localhost",
    "localhost.example.com",
    "127.0.0.1",
    undefined,
  ]) {
    expectFrozenForbidden({
      NODE_ENV: "development",
      ...(rpId === undefined ? {} : { RP_ID: rpId }),
      FROZEN_NOW: "2026-11-24T17:30:00Z",
    });
  }

  expectFrozenForbidden({
    NODE_ENV: "test",
    RP_ID: "maisonnee.fabertools.app",
    FROZEN_NOW: "2026-11-24T17:30:00Z",
  });
});
