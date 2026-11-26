import { createFileRoute } from "@tanstack/react-router";
import { CatalogueScreen } from "../../components/ui/CatalogueScreen";

/** Vitrine du design system : non liée, présente aussi en prod (`/_catalogue`). */
export const Route = createFileRoute("/_app/_catalogue")({
  component: CatalogueScreen,
});
