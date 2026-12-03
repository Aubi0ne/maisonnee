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

export type StepOutcome = { readonly ok: boolean };

/**
 * Un refus d'écriture garde le code `snake_case` du serveur (ou `network_error`) : le formulaire le
 * traduit, au lieu d'afficher un message générique pour tous les cas.
 */
export type SaveTaskOutcome =
  | { readonly ok: true; readonly task: TaskView }
  | { readonly ok: false; readonly code: string };

/** Ce que le client Hono expose d'une réponse en erreur, sans dépendre de `Response`. */
type ErrorResponse = {
  readonly status: number;
  json(): Promise<unknown>;
};

/** Le code d'erreur d'une réponse JSON `{ error }`, ou un code de repli lisible. */
async function failureCode(res: ErrorResponse): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown };
    if (typeof body.error === "string" && body.error.length > 0) return body.error;
  } catch {
    // Corps absent ou illisible : on garde le repli.
  }
  return res.status === 401 ? "unauthorized" : "unknown";
}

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
    checkStep: async (taskId: string, stepId: string): Promise<StepOutcome> => {
      try {
        const res = await api.tasks[":id"].steps[":stepId"].check.$post({
          param: { id: taskId, stepId },
          json: { id: crypto.randomUUID() },
        });
        await refresh();
        return { ok: res.ok };
      } catch {
        await refresh();
        return { ok: false };
      }
    },
    uncheckStep: async (taskId: string, stepId: string): Promise<StepOutcome> => {
      try {
        const res = await api.tasks[":id"].steps[":stepId"].uncheck.$post({
          param: { id: taskId, stepId },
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
        if (!res.ok) return { ok: false, code: await failureCode(res) };
        return { ok: true, task: (await res.json()).task };
      } catch {
        await refresh();
        return { ok: false, code: "network_error" };
      }
    },
    update: async (taskId: string, json: TaskPatchInput): Promise<SaveTaskOutcome> => {
      try {
        const res = await api.tasks[":id"].$patch({ param: { id: taskId }, json });
        await refresh();
        if (!res.ok) return { ok: false, code: await failureCode(res) };
        return { ok: true, task: (await res.json()).task };
      } catch {
        await refresh();
        return { ok: false, code: "network_error" };
      }
    },
  };
}
