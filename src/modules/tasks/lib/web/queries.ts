import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../../web/lib/api";
import type { NewTaskInput, TaskPatchInput, TasksPayload, TaskView } from "../../index";

/** Les tâches actives du foyer, leur dernière validation et celles du jour (ADR 0015). */
export const tasksQuery = queryOptions({
  queryKey: ["tasks"],
  queryFn: async (): Promise<TasksPayload> => {
    const res = await api.tasks.$get();
    if (!res.ok) throw new Error(`GET /api/tasks : ${res.status}`);
    return res.json();
  },
});

export type CompleteOutcome =
  | { readonly ok: true; readonly completionId: string }
  | { readonly ok: false };

export type CancelOutcome = { readonly ok: boolean };

export type SaveTaskOutcome =
  | { readonly ok: true; readonly task: TaskView }
  | { readonly ok: false };

/**
 * Valider (identifiant de validation généré par le client, donc rejouable) et annuler une
 * validation du jour. Toute mutation invalide la liste : l'état dérivé se recalcule à l'écran.
 */
export function useTaskActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: tasksQuery.queryKey });

  return {
    complete: async (taskId: string): Promise<CompleteOutcome> => {
      const completionId = crypto.randomUUID();
      try {
        const res = await api.tasks[":id"].complete.$post({
          param: { id: taskId },
          json: { id: completionId },
        });
        await refresh();
        return res.ok ? { ok: true, completionId } : { ok: false };
      } catch {
        await refresh();
        return { ok: false };
      }
    },
    cancel: async (taskId: string, completionId: string): Promise<CancelOutcome> => {
      try {
        const res = await api.tasks[":id"].completions[":completionId"].cancel.$post({
          param: { id: taskId, completionId },
        });
        await refresh();
        return { ok: res.ok };
      } catch {
        await refresh();
        return { ok: false };
      }
    },
  };
}

/** Création et modification d'une tâche : la liste est rafraîchie avant de rendre la main. */
export function useTaskMutations() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: tasksQuery.queryKey });

  return {
    create: async (json: NewTaskInput): Promise<SaveTaskOutcome> => {
      try {
        const res = await api.tasks.$post({ json });
        await refresh();
        if (!res.ok) return { ok: false };
        return { ok: true, task: (await res.json()).task };
      } catch {
        await refresh();
        return { ok: false };
      }
    },
    update: async (taskId: string, json: TaskPatchInput): Promise<SaveTaskOutcome> => {
      try {
        const res = await api.tasks[":id"].$patch({ param: { id: taskId }, json });
        await refresh();
        if (!res.ok) return { ok: false };
        return { ok: true, task: (await res.json()).task };
      } catch {
        await refresh();
        return { ok: false };
      }
    },
  };
}
