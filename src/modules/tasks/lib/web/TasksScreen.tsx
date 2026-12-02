import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { ScreenContent } from "../../../../web/components/ui/AppShell";
import { Avatar } from "../../../../web/components/ui/Avatar";
import { Button } from "../../../../web/components/ui/Button";
import { EmptyState } from "../../../../web/components/ui/EmptyState";
import { ICON_STROKE_WIDTH } from "../../../../web/components/ui/icon";
import { LargeTitle } from "../../../../web/components/ui/LargeTitle";
import { ListSection } from "../../../../web/components/ui/ListSection";
import { SegmentedControl } from "../../../../web/components/ui/SegmentedControl";
import { SkeletonList } from "../../../../web/components/ui/Skeleton";
import { TaskRow } from "../../../../web/components/ui/TaskRow";
import { TextField } from "../../../../web/components/ui/TextField";
import { fr } from "../../../../web/lib/i18n/fr";
import { MemberAvatar } from "../../../auth/web";
import {
  isFinished,
  matchesTaskSearch,
  statusGroupOf,
  taskStateFromView,
  type TaskMemberView,
  type TasksPayload,
  type TaskState,
  type TaskStatusGroup,
  type TaskView,
} from "../../index";
import { tasksQuery } from "./queries";
import { TaskSheet } from "./TaskSheet";
import { useTaskFormSheet } from "./taskFormSheet";
import { useTaskSheet } from "./taskSheet";

const text = fr.taskList;

type Grouping = "owner" | "status";

type Entry = { readonly view: TaskView; readonly state: TaskState };

const STATUS_ORDER: readonly TaskStatusGroup[] = ["late", "todo", "upToDate"];

function entriesOf(payload: TasksPayload): readonly Entry[] {
  const today = Temporal.PlainDate.from(payload.today);
  const now = Temporal.Instant.from(payload.now);
  const names = new Map(payload.members.map((member) => [member.id, member.name]));
  return payload.tasks.map((view) => ({
    view,
    state: taskStateFromView(view, today, payload.timeZone, names, now),
  }));
}

const ownerAvatar = (member: TaskMemberView | undefined) =>
  member
    ? { name: member.name, tint: member.tint, ...(member.avatar ? { emoji: member.avatar } : {}) }
    : undefined;

type RowsProps = {
  entries: readonly Entry[];
  members: ReadonlyMap<string, TaskMemberView>;
  showOwner: boolean;
  done?: boolean;
  onOpen: (taskId: string) => void;
};

function Rows({ entries, members, showOwner, done = false, onOpen }: RowsProps) {
  return entries.map(({ view, state }) => (
    <TaskRow
      key={view.id}
      emoji={view.emoji}
      title={view.title}
      reason={state.reason}
      trigger={view.trigger}
      owner={showOwner ? ownerAvatar(members.get(view.ownerId)) : undefined}
      done={done}
      overdue={state.isOverdue}
      openLabel={text.open(view.title)}
      onOpen={() => onOpen(view.id)}
    />
  ));
}

/**
 * Onglet Tâches : toutes les tâches actives du foyer, cherchables par titre et regroupées par owner
 * ou par statut ; les ponctuelles terminées dans une section repliable. Un tap ouvre la fiche.
 */
export function TasksScreen() {
  const sheet = useTaskSheet();
  const form = useTaskFormSheet();
  const { data, isPending, isError, refetch } = useQuery(tasksQuery);
  const [query, setQuery] = useState("");
  const [grouping, setGrouping] = useState<Grouping>("owner");
  const [finishedOpen, setFinishedOpen] = useState(false);

  const header = (
    <LargeTitle
      title={fr.tasks.title}
      actions={
        <>
          <Button
            variant="plain"
            aria-label={fr.tasks.newTask}
            className="px-3"
            onClick={form.openNew}
          >
            <Plus aria-hidden="true" className="size-6" strokeWidth={ICON_STROKE_WIDTH} />
          </Button>
          <MemberAvatar />
        </>
      }
    />
  );

  if (isPending) {
    return (
      <>
        {header}
        <ScreenContent>
          <SkeletonList rows={5} />
        </ScreenContent>
      </>
    );
  }
  if (isError || !data) {
    return (
      <>
        {header}
        <ScreenContent className="flex flex-1 items-center justify-center pb-8">
          <EmptyState
            emoji="☁️"
            title={text.loadFailed}
            action={
              <Button variant="secondary" onClick={() => void refetch()}>
                {text.retry}
              </Button>
            }
          />
        </ScreenContent>
        <TaskSheet />
      </>
    );
  }

  const members = new Map(data.members.map((member) => [member.id, member]));
  const all = entriesOf(data);
  const matching = all.filter((entry) => matchesTaskSearch(entry.view.title, query));
  const active = matching.filter((entry) => !isFinished(entry.view));
  const finished = matching.filter((entry) => isFinished(entry.view));

  const groups =
    grouping === "owner"
      ? data.members.map((member) => ({
          key: member.id,
          title: member.name,
          leading: (
            <Avatar
              name={member.name}
              tint={member.tint}
              emoji={member.avatar ?? undefined}
              size={24}
            />
          ),
          tone: "default" as const,
          entries: active.filter((entry) => entry.view.ownerId === member.id),
        }))
      : STATUS_ORDER.map((status) => ({
          key: status,
          title: text.status[status],
          leading: null,
          tone: status === "late" ? ("late" as const) : ("default" as const),
          entries: active.filter((entry) => statusGroupOf(entry.state) === status),
        }));

  return (
    <>
      {header}
      <ScreenContent className="flex flex-col gap-4 pb-4">
        <TextField
          type="search"
          label={text.searchLabel}
          placeholder={text.searchPlaceholder}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <SegmentedControl
          label={text.groupingLabel}
          options={text.grouping}
          value={grouping}
          onValueChange={setGrouping}
        />
      </ScreenContent>
      <ScreenContent className="flex flex-col gap-6 pb-8">
        {all.length === 0 ? (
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
        ) : matching.length === 0 ? (
          <div className="flex flex-1 items-center justify-center py-10">
            <EmptyState
              emoji={text.noResult.emoji}
              title={text.noResult.title}
              description={text.noResult.description}
            />
          </div>
        ) : null}
        {groups
          .filter((group) => group.entries.length > 0)
          .map((group) => (
            <ListSection
              key={group.key}
              title={group.title}
              tone={group.tone}
              leading={group.leading}
              count={group.entries.length}
            >
              <Rows
                entries={group.entries}
                members={members}
                showOwner={grouping === "status"}
                onOpen={sheet.show}
              />
            </ListSection>
          ))}
        {finished.length > 0 ? (
          <ListSection
            title={text.finished}
            count={finished.length}
            onTitleClick={() => setFinishedOpen((open) => !open)}
            expanded={finishedOpen}
          >
            <Rows entries={finished} members={members} showOwner done onOpen={sheet.show} />
          </ListSection>
        ) : null}
      </ScreenContent>
      <TaskSheet />
    </>
  );
}
