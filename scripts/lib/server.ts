// Serveur de prod buildé (`bun run build`) lancé sur une base donnée et un port libre.
// Utilisé par `e2e` (with-server.ts) et `shots` (shots.ts).
import { existsSync } from "node:fs";

const SERVER_ENTRY = "dist/server/main.js";
const READY_MARKER = "écoute sur";

export type RunningServer = {
  baseUrl: string;
  /** Arrête le serveur (SIGTERM, puis SIGKILL au bout de 5 s) ; idempotent. */
  stop: () => Promise<void>;
};

/** Lève une erreur si le build (PWA + serveur) est absent. */
export function assertBuilt() {
  if (!existsSync("dist/web/index.html") || !existsSync(SERVER_ENTRY)) {
    throw new Error("dist/ absent ou incomplet : lancer `bun run build` d'abord.");
  }
}

function freePort(): number {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = probe;
  void probe.stop(true);
  if (port === undefined) throw new Error("Aucun port libre trouvé");
  return port;
}

/** Relaie la sortie du serveur en continu et se résout quand il annonce écouter. */
function forwardUntilReady(stream: ReadableStream<Uint8Array>): Promise<void> {
  return new Promise((resolve, reject) => {
    void (async () => {
      const decoder = new TextDecoder();
      let seen = "";
      let ready = false;
      for await (const chunk of stream) {
        const text = decoder.decode(chunk, { stream: true });
        process.stdout.write(text);
        if (ready) continue;
        seen += text;
        if (seen.includes(READY_MARKER)) {
          ready = true;
          resolve();
        }
      }
      if (!ready) reject(new Error("Le serveur s'est arrêté avant d'écouter."));
    })().catch(reject);
  });
}

export type StartServerOptions = {
  readonly readyTimeoutMs?: number | undefined;
  readonly frozenNow?: string | undefined;
};

export async function startServer(
  databasePath: string,
  { readyTimeoutMs = 15_000, frozenNow }: StartServerOptions = {},
): Promise<RunningServer> {
  const port = freePort();
  const baseUrl = `http://localhost:${port}`;
  const env: Record<string, string | undefined> = {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    DATABASE_PATH: databasePath,
    RP_ID: "localhost",
    ORIGIN: baseUrl,
  };
  if (frozenNow !== undefined) env["FROZEN_NOW"] = frozenNow;
  else delete env["FROZEN_NOW"];
  const server = Bun.spawn(["bun", SERVER_ENTRY], {
    env,
    stdout: "pipe",
    stderr: "inherit",
  });

  let stopping: Promise<void> | undefined;
  const stop = () =>
    (stopping ??= (async () => {
      if (server.exitCode !== null || server.signalCode !== null) return;
      server.kill("SIGTERM");
      const force = setTimeout(() => server.kill("SIGKILL"), 5_000);
      await server.exited;
      clearTimeout(force);
    })());

  let timer: Timer | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Le serveur n'écoute pas après ${readyTimeoutMs} ms.`)),
      readyTimeoutMs,
    );
  });
  try {
    await Promise.race([forwardUntilReady(server.stdout), timeout]);
  } catch (error) {
    await stop();
    throw error;
  } finally {
    clearTimeout(timer);
  }
  return { baseUrl, stop };
}
