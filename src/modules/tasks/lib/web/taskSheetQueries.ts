import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../../web/lib/api";
import type { TaskActivityPayload } from "../../index";
import { tasksQuery } from "./queries";

/**
 * L'activité d'une tâche (20 dernières entrées). Sa clé commence par celle de `tasksQuery` :
 * toute mutation qui rafraîchit la liste (valider, annuler) rafraîchit aussi l'activité ouverte.
 */
export const taskActivityQuery = (taskId: string) =>
  queryOptions({
    queryKey: [...tasksQuery.queryKey, taskId, "activity"],
    queryFn: async (): Promise<TaskActivityPayload> => {
      const res = await api.tasks[":id"].activity.$get({ param: { id: taskId } });
      if (!res.ok) throw new Error(`GET /api/tasks/${taskId}/activity : ${res.status}`);
      return res.json();
    },
  });

/** Suppression douce et restauration (toast « Annuler ») ; la liste est rafraîchie ensuite. */
export function useTaskLifecycle() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: tasksQuery.queryKey });
  const run = async (
    call: () => Promise<{ readonly ok: boolean }>,
  ): Promise<{ readonly ok: boolean }> => {
    try {
      const res = await call();
      await refresh();
      return { ok: res.ok };
    } catch {
      await refresh();
      return { ok: false };
    }
  };

  return {
    remove: (taskId: string) => run(() => api.tasks[":id"].$delete({ param: { id: taskId } })),
    restore: (taskId: string) =>
      run(() => api.tasks[":id"].restore.$post({ param: { id: taskId } })),
  };
}
