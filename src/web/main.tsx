import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { captureInstallPrompt } from "../modules/install/web";
import { MotionProvider } from "./components/ui/motion";
import { onSessionLost } from "./lib/api";
import { fr } from "./lib/i18n/fr";
import { registerServiceWorker } from "./lib/serviceWorker";
import type { routeTree as RouteTree } from "./routeTree.gen";
import "./styles/app.css";

const makeRouter = (routeTree: typeof RouteTree, queryClient: QueryClient) =>
  createRouter({ routeTree, context: { queryClient } });

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof makeRouter>;
  }
}

document.title = fr.app.name;
captureInstallPrompt();
registerServiceWorker();

const root = document.getElementById("root");
if (!root) throw new Error("#root introuvable dans index.html");

async function mount(container: HTMLElement) {
  if (typeof globalThis.Temporal === "undefined") {
    await import("temporal-polyfill/global");
  }
  const [{ meQuery, setSignedIn }, { routeTree }] = await Promise.all([
    import("../modules/auth/web"),
    import("./routeTree.gen"),
  ]);
  const queryClient = new QueryClient();
  const router = makeRouter(routeTree, queryClient);

  // Un 401 alors que l'app croyait le membre connecté (retiré, session expirée) renvoie vers
  // `/bienvenue` ; sans session connue (pages d'entrée), il n'y a rien à perdre.
  onSessionLost(() => {
    if (!queryClient.getQueryData(meQuery.queryKey)) return;
    queryClient.clear();
    setSignedIn(queryClient, null);
    void router.navigate({ to: "/bienvenue" });
  });

  createRoot(container).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <MotionProvider>
          <RouterProvider router={router} />
        </MotionProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

void mount(root);
