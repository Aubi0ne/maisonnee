import { createFileRoute } from "@tanstack/react-router";
import { fr } from "../lib/i18n/fr";

export const Route = createFileRoute("/")({
  component: HomeScreen,
});

function HomeScreen() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg px-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-center min-[390px]:px-5">
      <div
        aria-hidden="true"
        className="mb-6 flex size-18 items-center justify-center rounded-row bg-accent-soft text-[2.5rem] leading-none"
      >
        {fr.app.emoji}
      </div>
      <h1 className="text-large-title font-bold tracking-tight text-label">{fr.app.name}</h1>
      <p className="mt-2 max-w-80 text-subhead text-label-2">{fr.home.tagline}</p>
    </main>
  );
}
