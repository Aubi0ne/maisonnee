// Démarre le serveur de prod (`dist/` déjà buildé) sur une base SQLite temporaire migrée et un
// port libre, lance la commande passée avec BASE_URL, puis arrête tout et nettoie.
// Usage : bun scripts/with-server.ts <commande> [args…]   (utilisé par `e2e` et `shots`)
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const command = process.argv.slice(2);
if (command.length === 0) {
  console.error("Usage : bun scripts/with-server.ts <commande> [args…]");
  process.exit(2);
}
if (!existsSync("dist/index.html")) {
  console.error("dist/ absent : lancer `bun run build` d'abord.");
  process.exit(2);
}

function freePort(): number {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = probe;
  void probe.stop(true);
  if (port === undefined) throw new Error("Aucun port libre trouvé");
  return port;
}

async function waitUntilListening(server: Bun.Subprocess<"ignore", "pipe", "inherit">) {
  const decoder = new TextDecoder();
  let output = "";
  for await (const chunk of server.stdout) {
    const text = decoder.decode(chunk, { stream: true });
    process.stdout.write(text);
    output += text;
    if (output.includes("écoute sur")) return;
  }
  throw new Error("Le serveur s'est arrêté avant d'écouter.");
}

const dir = mkdtempSync(join(tmpdir(), "maisonnee-run-"));
const port = freePort();
const baseUrl = `http://localhost:${port}`;

const server = Bun.spawn(["bun", "src/server/main.ts"], {
  env: {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    DATABASE_PATH: join(dir, "maisonnee.db"),
    RP_ID: "localhost",
    ORIGIN: baseUrl,
  },
  stdout: "pipe",
  stderr: "inherit",
});

let exitCode = 1;
try {
  await waitUntilListening(server);
  const child = Bun.spawn(command, {
    env: { ...process.env, BASE_URL: baseUrl },
    stdio: ["inherit", "inherit", "inherit"],
  });
  exitCode = await child.exited;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
} finally {
  server.kill("SIGTERM");
  await server.exited;
  rmSync(dir, { recursive: true, force: true });
}
process.exit(exitCode);
