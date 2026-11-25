import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Link, Outlet } from "@tanstack/react-router";
import { fr } from "../lib/i18n/fr";

export type RouterContext = { queryClient: QueryClient };

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  notFoundComponent: NotFound,
});

function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg px-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-center">
      <h1 className="text-title-2 font-bold text-label">{fr.notFound.title}</h1>
      <Link
        to="/"
        className="inline-flex min-h-11 items-center rounded-field px-4 text-body font-semibold text-accent"
      >
        {fr.notFound.backHome}
      </Link>
    </main>
  );
}
