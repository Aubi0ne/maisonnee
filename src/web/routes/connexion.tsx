import { createFileRoute } from "@tanstack/react-router";
import { LoginScreen, redirectIfSignedIn } from "../../modules/auth/web";

export const Route = createFileRoute("/connexion")({
  beforeLoad: ({ context }) => redirectIfSignedIn(context.queryClient),
  component: LoginScreen,
});
