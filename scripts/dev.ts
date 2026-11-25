// `bun run dev` : API Hono en watch + Vite (proxy /api → API). Ctrl+C arrête les deux.
const api = Bun.spawn(["bun", "--watch", "src/server/main.ts"], {
  stdio: ["inherit", "inherit", "inherit"],
});
const web = Bun.spawn(["bunx", "--bun", "vite"], { stdio: ["inherit", "inherit", "inherit"] });

function stop() {
  api.kill();
  web.kill();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

await Promise.race([api.exited, web.exited]);
stop();
process.exit(0);
