import { useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { useRef } from "react";

/**
 * Les réglages du foyer sont une sheet adressable par `?reglages` : l'ouvrir ajoute une entrée
 * d'historique, donc « retour » la ferme. La fermer par la sheet elle-même revient en arrière si
 * c'est nous qui l'avons ouverte, sinon (lien direct) retire simplement le paramètre.
 */
export function useSettingsSheet() {
  const navigate = useNavigate();
  const router = useRouter();
  const search = useSearch({ strict: false });
  const openedHere = useRef(false);
  const open = search.reglages === true;

  return {
    open,
    show: () => {
      openedHere.current = true;
      void navigate({ to: ".", search: (previous) => ({ ...previous, reglages: true }) });
    },
    close: () => {
      if (openedHere.current) {
        router.history.back();
      } else {
        void navigate({ to: ".", search: {}, replace: true });
      }
      openedHere.current = false;
    },
  };
}
