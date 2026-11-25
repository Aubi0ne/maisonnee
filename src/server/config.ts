import { z } from "zod";

const Env = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_PATH: z.string().min(1).optional(),
    RP_ID: z.string().min(1).optional(),
    ORIGIN: z.url({ protocol: /^https?$/ }).optional(),
  })
  .superRefine((env, ctx) => {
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
  }))
  .superRefine((config, ctx) => {
    const host = new URL(config.origin).hostname;
    if (host !== config.rpId && !host.endsWith(`.${config.rpId}`)) {
      ctx.addIssue({
        code: "custom",
        path: ["RP_ID"],
        message: `doit être le domaine d'ORIGIN (${host}) ou un de ses suffixes`,
      });
    }
  });

export type Config = z.output<typeof Env>;

/** Lit et valide la configuration ; lève une erreur lisible listant chaque variable fautive. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const parsed = Env.safeParse(env);
  if (parsed.success) return parsed.data;
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".") || "(env)"} : ${i.message}`);
  throw new Error(`Configuration invalide (variables d'environnement) :\n${lines.join("\n")}`);
}
