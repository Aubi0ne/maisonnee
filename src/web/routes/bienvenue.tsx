import { createFileRoute } from "@tanstack/react-router";
import { redirectIfSignedIn, WelcomeScreen } from "../../modules/auth/web";

export const Route = createFileRoute("/bienvenue")({
  beforeLoad: ({ context }) => redirectIfSignedIn(context.queryClient),
  component: WelcomeScreen,
});
