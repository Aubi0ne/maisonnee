import { z } from "zod";

function parseInstant(value: string): Temporal.Instant | undefined {
  try {
    return Temporal.Instant.from(value);
  } catch {
    return undefined;
  }
}

function validateFrozenNow(
  env: { readonly FROZEN_NOW?: string | undefined; readonly RP_ID?: string | undefined },
  ctx: z.RefinementCtx,
): void {
  if (env.FROZEN_NOW === undefined) return;
  if (!parseInstant(env.FROZEN_NOW)) {
    ctx.addIssue({
      code: "custom",
      path: ["FROZEN_NOW"],
      message: "instant ISO 8601 invalide (ex. 2026-11-24T17:30:00Z)",
    });
  }
  if (env.RP_ID !== "localhost") {
    ctx.addIssue({
      code: "custom",
      path: ["FROZEN_NOW"],
      message: 'interdit quand RP_ID n\'est pas exactement "localhost" (ADR 0016)',
    });
  }
}

const Env = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_PATH: z.string().min(1).optional(),
    RP_ID: z.string().min(1).optional(),
    ORIGIN: z.url({ protocol: /^https?$/ }).optional(),
    FROZEN_NOW: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    validateFrozenNow(env, ctx);
    if (env.NODE_ENV !== "production") return;
    for (const key of ["DATABASE_PATH", "RP_ID", "ORIGIN"] as const) {
      if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: "requis en production" });
    }
  })
  .transform((env) => ({
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    databasePath: env.DATABASE_PATH ?? "data/maisonnee.db",
    rpId: env.RP_ID ?? "localhost",
    origin: env.ORIGIN ?? `http://localhost:${env.PORT}`,
    frozenNow: env.FROZEN_NOW === undefined ? undefined : Temporal.Instant.from(env.FROZEN_NOW),
  }));

export type Config = z.output<typeof Env>;

/** Lit et valide la configuration ; lève une erreur lisible listant chaque variable fautive. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const parsed = Env.safeParse(env);
  if (parsed.success) return parsed.data;
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".") || "(env)"} : ${i.message}`);
  throw new Error(`Configuration invalide (variables d'environnement) :\n${lines.join("\n")}`);
}
