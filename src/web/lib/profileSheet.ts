import { useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { useRef } from "react";

/**
 * Le profil est une sheet adressable par `?profil` : l'ouvrir ajoute une entrée d'historique, donc
 * « retour » la ferme. La fermer par la sheet elle-même revient en arrière si c'est nous qui l'avons
 * ouverte, sinon (lien direct) retire simplement le paramètre.
 */
export function useProfileSheet() {
  const navigate = useNavigate();
  const router = useRouter();
  const search = useSearch({ strict: false });
  const openedHere = useRef(false);
  const open = search.profil === true;

  return {
    open,
    show: () => {
      openedHere.current = true;
      void navigate({ to: ".", search: (previous) => ({ ...previous, profil: true }) });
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
