import { useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { useTaskFormSheet } from "./taskFormSheet";

/**
 * Paramètre d'URL de la fiche, validé par les routes Aujourd'hui et Tâches. `?tache=…` (le
 * formulaire) est validé par le layout `/_app`, qui monte `TaskFormHost`.
 */
export type TaskSheetSearch = {
  /** `?fiche=<id>` : la fiche tâche ouverte. */
  readonly fiche?: string;
};

export function validateTaskSheetSearch(search: Record<string, unknown>): TaskSheetSearch {
  const fiche = search["fiche"];
  return typeof fiche === "string" && fiche.length > 0 ? { fiche } : {};
}

/** La fiche a été ouverte par l'app (pas par un lien direct) : la fermer revient en arrière. */
let openedFromApp = false;
/** « Modifier » vient de remplacer la fiche par le formulaire : sa fermeture n'a rien à défaire. */
let leaving = false;

const without = (search: Record<string, unknown>, key: string) => {
  const next = { ...search };
  delete next[key];
  return next;
};

/**
 * La fiche tâche est une sheet adressable par `?fiche=<id>` : l'ouvrir ajoute une entrée
 * d'historique, donc « retour » la ferme ; un lien direct la ferme en retirant le paramètre.
 * « Modifier » remplace la fiche par le formulaire de modification (`?tache=<id>`).
 */
export function useTaskSheet() {
  const navigate = useNavigate();
  const router = useRouter();
  const search = useSearch({ strict: false }) as TaskSheetSearch;
  const form = useTaskFormSheet();

  return {
    taskId: search.fiche,
    show: (taskId: string) => {
      openedFromApp = true;
      leaving = false;
      void navigate({
        to: ".",
        search: (previous) => ({ ...previous, fiche: taskId }),
      });
    },
    close: () => {
      if (leaving) {
        leaving = false;
        return;
      }
      if (openedFromApp) {
        router.history.back();
      } else {
        void navigate({
          to: ".",
          search: (previous) => without(previous, "fiche"),
          replace: true,
        });
      }
      openedFromApp = false;
    },
    /**
     * Ferme la fiche et ouvre le formulaire de modification à sa place : fermer le formulaire
     * revient alors là où la fiche avait été ouverte.
     */
    edit: (taskId: string) => {
      leaving = true;
      const fromApp = openedFromApp;
      openedFromApp = false;
      form.replaceWithEdit(taskId, "fiche", fromApp);
    },
  };
}
