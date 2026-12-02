import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { ScreenContent } from "../../../../web/components/ui/AppShell";
import { Button } from "../../../../web/components/ui/Button";
import { EmptyState } from "../../../../web/components/ui/EmptyState";
import { LargeTitle } from "../../../../web/components/ui/LargeTitle";
import { ListRow, ListSection } from "../../../../web/components/ui/ListSection";
import { SkeletonList } from "../../../../web/components/ui/Skeleton";
import { fr } from "../../../../web/lib/i18n/fr";
import { MemberAvatar } from "../../../auth/web";
import { tasksQuery } from "./queries";
import { useTaskFormSheet } from "./taskFormSheet";

/**
 * Onglet Tâches : la liste simple des tâches du foyer ouvre leur formulaire de modification. La vue
 * complète (recherche, regroupements, inbox, propositions) arrive avec le ticket 4.
 */
export function TasksScreen() {
  const form = useTaskFormSheet();
  const { data, isPending, isError, refetch } = useQuery(tasksQuery);
  const actions = (
    <>
      <Button variant="plain" aria-label={fr.tasks.newTask} className="px-3" onClick={form.openNew}>
        <Plus aria-hidden="true" className="size-6" strokeWidth={1.75} />
      </Button>
      <MemberAvatar />
    </>
  );

  if (isPending) {
    return (
      <>
        <LargeTitle title={fr.tasks.title} actions={actions} />
        <ScreenContent>
          <SkeletonList rows={4} />
        </ScreenContent>
      </>
    );
  }
  if (isError || !data) {
    return (
      <>
        <LargeTitle title={fr.tasks.title} actions={actions} />
        <ScreenContent className="flex flex-1 items-center justify-center pb-8">
          <EmptyState
            emoji="☁️"
            title={fr.tasks.loadFailed}
            action={
              <Button variant="secondary" onClick={() => void refetch()}>
                {fr.tasks.retry}
              </Button>
            }
          />
        </ScreenContent>
      </>
    );
  }

  const names = new Map(data.members.map((member) => [member.id, member.name]));

  return (
    <>
      <LargeTitle title={fr.tasks.title} actions={actions} />
      <ScreenContent className="flex flex-col gap-6 pb-8">
        {data.tasks.length === 0 ? (
          <div className="flex flex-1 items-center justify-center py-10">
            <EmptyState
              emoji={fr.tasks.empty.emoji}
              title={fr.tasks.empty.title}
              description={fr.tasks.empty.description}
              action={
                <Button variant="secondary" onClick={form.openNew}>
                  {fr.tasks.newTask}
                </Button>
              }
            />
          </div>
        ) : (
          <ListSection title={fr.tasks.all} count={data.tasks.length}>
            {data.tasks.map((task) => (
              <ListRow key={task.id}>
                <span aria-hidden="true" className="text-headline">
                  {task.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-headline font-semibold text-label break-words">
                    {task.title}
                  </span>
                  <span className="block text-subhead text-label-2 break-words">
                    {names.get(task.ownerId) ?? ""} · {task.state.reason}
                  </span>
                </span>
                <Button
                  variant="plain"
                  aria-label={fr.tasks.edit(task.title)}
                  onClick={() => form.openEdit(task.id)}
                >
                  {fr.tasks.editAction}
                </Button>
              </ListRow>
            ))}
          </ListSection>
        )}
      </ScreenContent>
    </>
  );
}
