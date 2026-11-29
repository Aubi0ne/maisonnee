import { useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { useRef } from "react";

/**
 * La fiche d'un membre est une sheet adressable par `?membre=<id>` : l'ouvrir ajoute une entrée
 * d'historique, donc « retour » la ferme (même principe que `useProfileSheet`).
 */
export function useMemberSheet() {
  const navigate = useNavigate();
  const router = useRouter();
  const search = useSearch({ strict: false });
  const openedHere = useRef(false);

  return {
    memberId: search.membre,
    show: (memberId: string) => {
      openedHere.current = true;
      void navigate({ to: ".", search: (previous) => ({ ...previous, membre: memberId }) });
    },
    close: () => {
      if (openedHere.current) {
        router.history.back();
      } else {
        void navigate({
          to: ".",
          search: (previous) => (previous.profil ? { profil: true } : {}),
          replace: true,
        });
      }
      openedHere.current = false;
    },
  };
}
