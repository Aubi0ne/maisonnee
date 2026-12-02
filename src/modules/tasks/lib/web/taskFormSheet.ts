import { useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { useRef } from "react";

/** La sheet a été ouverte par l'app : « Annuler » revient à l'écran précédent. */
let openedFromApp = false;

/**
 * La sheet de tâche est adressable par `?tache=nouvelle` ou `?tache=<id>` : le bouton `+` et
 * « Modifier » ajoutent une entrée d'historique, donc « retour » ferme la sheet. Un lien direct la
 * ferme sans quitter l'app.
 */
export function useTaskFormSheet() {
  const navigate = useNavigate();
  const router = useRouter();
  const search = useSearch({ strict: false });
  const openedHere = useRef(false);
  const target = typeof search.tache === "string" ? search.tache : undefined;

  return {
    target,
    open: target !== undefined,
    openNew: () => {
      openedFromApp = true;
      openedHere.current = true;
      void navigate({ to: ".", search: (previous) => ({ ...previous, tache: "nouvelle" }) });
    },
    openEdit: (taskId: string) => {
      openedFromApp = true;
      openedHere.current = true;
      void navigate({ to: ".", search: (previous) => ({ ...previous, tache: taskId }) });
    },
    close: () => {
      const fromApp = openedFromApp || openedHere.current;
      openedFromApp = false;
      openedHere.current = false;
      if (fromApp) {
        router.history.back();
        return;
      }
      void navigate({
        to: ".",
        search: (previous) => {
          const next = { ...previous } as Record<string, unknown>;
          delete next["tache"];
          return next;
        },
        replace: true,
      });
    },
  };
}
