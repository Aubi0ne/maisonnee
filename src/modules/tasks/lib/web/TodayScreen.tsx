import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { ScreenContent } from "../../../../web/components/ui/AppShell";
import { Button } from "../../../../web/components/ui/Button";
import { EmptyState } from "../../../../web/components/ui/EmptyState";
import { LargeTitle } from "../../../../web/components/ui/LargeTitle";
import { ListSection } from "../../../../web/components/ui/ListSection";
import { SegmentedControl } from "../../../../web/components/ui/SegmentedControl";
import { SkeletonList } from "../../../../web/components/ui/Skeleton";
import { TaskRow, type TaskRowProps } from "../../../../web/components/ui/TaskRow";
import { toast } from "../../../../web/components/ui/Toast";
import { fr } from "../../../../web/lib/i18n/fr";
import { MemberAvatar, meQuery } from "../../../auth/web";
import {
  formatDayLabel,
  summarizeToday,
  taskFromView,
  taskScopeOwner,
  taskStateFromView,
  type Task,
  type TaskMemberView,
  type TaskState,
  type TasksPayload,
  type TaskView,
} from "../../index";
import { tasksQuery, useTaskActions } from "./queries";
import { useTaskFormSheet } from "./taskFormSheet";
import { TaskSheet } from "./TaskSheet";
import { useTaskSheet } from "./taskSheet";

type Scope = "me" | "household";

type Entry = {
  readonly task: Task;
  readonly state: TaskState;
  readonly view: TaskView;
  /** Pendant un cycle, la portée « Moi » suit l'owner de l'étape en cours. */
  readonly scopeOwnerId: string;
  readonly currentStep?: TaskView["steps"][number] | undefined;
  readonly lastStep?: TaskView["steps"][number] | undefined;
};

function entriesOf(payload: TasksPayload): readonly Entry[] {
  const today = Temporal.PlainDate.from(payload.today);
  const now = Temporal.Instant.from(payload.now);
  const names = new Map(payload.members.map((member) => [member.id, member.name]));
  return payload.tasks.map((view) => {
    const task = taskFromView(view);
    const currentStep = view.steps.find((step) => step.id === view.cycle?.currentStepId);
    const cycleActive =
      view.cycle !== null &&
      view.cycle.done > 0 &&
      !view.cycle.completed &&
      currentStep !== undefined;
    return {
      task,
      state: taskStateFromView(view, today, payload.timeZone, names, now),
      view,
      scopeOwnerId: taskScopeOwner(task, {
        cycleActive,
        ...(currentStep === undefined ? {} : { currentStep }),
      }),
      ...(currentStep === undefined ? {} : { currentStep }),
      ...(view.steps.at(-1) === undefined ? {} : { lastStep: view.steps.at(-1) }),
    };
  });
}

function ownerForScope(
  scope: Scope,
  ownerId: string,
  members: ReadonlyMap<string, TaskMemberView>,
): TaskRowProps["owner"] {
  if (scope !== "household") return undefined;
  const owner = members.get(ownerId);
  if (!owner) return undefined;
  return {
    name: owner.name,
    tint: owner.tint,
    ...(owner.avatar ? { emoji: owner.avatar } : {}),
  };
}

/** Bannière calme : X faites sur Y, ou le message « tout est fait ». */
function Summary({ states }: { states: readonly TaskState[] }) {
  const summary = summarizeToday(states);
  const circumference = 2 * Math.PI * 18;
  const ratio = summary.total === 0 ? 0 : summary.done / summary.total;
  return (
    <div className="flex items-center gap-3 rounded-row bg-surface p-4 shadow-1">
      <svg viewBox="0 0 44 44" className="size-11 shrink-0" aria-hidden="true">
        <circle cx="22" cy="22" r="18" fill="none" stroke="var(--surface-3)" strokeWidth="5" />
        <circle
          cx="22"
          cy="22"
          r="18"
          fill="none"
          stroke="var(--done)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          transform="rotate(-90 22 22)"
        />
      </svg>
      <div className="min-w-0">
        {summary.remaining === 0 ? (
          <>
            <p className="text-headline font-semibold text-label">
              {fr.today.summary.allDone.title}
            </p>
            <p className="text-subhead text-label-2">{fr.today.summary.allDone.description}</p>
          </>
        ) : (
          <>
            <p className="text-headline font-semibold text-label tabular-nums">
              {fr.today.summary.progress(summary.done, summary.total)}
            </p>
            <p className="text-subhead text-label-2 tabular-nums">
              {fr.today.summary.remaining(summary.remaining, summary.late)}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <ScreenContent className="flex flex-1 items-center justify-center pb-8">
      <EmptyState
        emoji="☁️"
        title={fr.today.loadFailed}
        action={
          <Button variant="secondary" onClick={onRetry}>
            {fr.today.retry}
          </Button>
        }
      />
    </ScreenContent>
  );
}

type TaskGroupProps = {
  title: string;
  tone?: "default" | "late";
  count?: number;
  entries: readonly Entry[];
  scope: Scope;
  members: ReadonlyMap<string, TaskMemberView>;
  done?: boolean;
  overdue?: boolean;
  onTitleClick?: () => void;
  expanded?: boolean;
  actionLabel: (title: string) => string;
  onAction: (entry: Entry) => void;
  /** Tap sur le corps de la ligne : ouvre la fiche tâche, sans valider. */
  onOpen: (taskId: string) => void;
};

function TaskGroup({
  title,
  tone,
  count,
  entries,
  scope,
  members,
  done,
  overdue,
  onTitleClick,
  expanded,
  actionLabel,
  onAction,
  onOpen,
}: TaskGroupProps) {
  if (entries.length === 0) return null;
  return (
    <ListSection
      title={title}
      tone={tone}
      count={count}
      onTitleClick={onTitleClick}
      expanded={expanded}
    >
      {entries.map((entry) => (
        <TaskRow
          key={entry.task.id}
          emoji={entry.task.emoji}
          title={entry.task.title}
          reason={entry.state.reason}
          trigger={entry.task.trigger}
          owner={ownerForScope(scope, entry.scopeOwnerId, members)}
          stepRing={
            entry.view.steps.length === 0
              ? undefined
              : {
                  done: entry.view.cycle?.done ?? 0,
                  total: entry.view.steps.length,
                  late: entry.view.cycle?.isLate ?? false,
                }
          }
          done={done}
          overdue={overdue}
          actionLabel={actionLabel(entry.task.title)}
          onAction={() => onAction(entry)}
          openLabel={fr.taskList.open(entry.task.title)}
          onOpen={() => onOpen(entry.task.id)}
        />
      ))}
    </ListSection>
  );
}

/** Écran Aujourd'hui : les tâches du jour filtrées sur Moi ou Foyer, validables d'un geste. */
export function TodayScreen() {
  const { data: me } = useQuery(meQuery);
  const { data, isPending, isError, refetch } = useQuery(tasksQuery);
  const [scope, setScope] = useState<Scope>("me");
  const [doneOpen, setDoneOpen] = useState(true);
  const inFlight = useRef(new Set<string>());
  const actions = useTaskActions();
  const form = useTaskFormSheet();
  const headerActions = (
    <>
      <Button variant="plain" aria-label={fr.tasks.newTask} className="px-3" onClick={form.openNew}>
        <Plus aria-hidden="true" className="size-6" strokeWidth={1.75} />
      </Button>
      <MemberAvatar />
    </>
  );
  const sheet = useTaskSheet();

  if (isPending) {
    return (
      <>
        <LargeTitle title={fr.today.title} actions={headerActions} />
        <ScreenContent>
          <SkeletonList rows={4} />
        </ScreenContent>
      </>
    );
  }
  if (isError || !data) {
    return (
      <>
        <LargeTitle title={fr.today.title} actions={headerActions} />
        <ErrorState onRetry={() => void refetch()} />
      </>
    );
  }

  const today = Temporal.PlainDate.from(data.today);
  const membersById = new Map(data.members.map((member) => [member.id, member]));
  const scoped = entriesOf(data).filter(
    (entry) => scope === "household" || entry.scopeOwnerId === me?.member.id,
  );
  const late = scoped.filter((entry) => entry.state.section === "late");
  const due = scoped.filter((entry) => entry.state.section === "todo");
  const done = scoped.filter((entry) => entry.state.section === "done");
  const tomorrow = scoped.filter((entry) => entry.state.section === "tomorrow");
  const hasSections = late.length + due.length + done.length + tomorrow.length > 0;

  const cancelById = async (taskId: string, completionId: string) => {
    if (inFlight.current.has(taskId)) return;
    inFlight.current.add(taskId);
    try {
      const outcome = await actions.cancel(taskId, completionId);
      if (!outcome.ok) toast({ message: fr.today.cancelFailed });
    } finally {
      inFlight.current.delete(taskId);
    }
  };

  const checkStep = async (entry: Entry, stepId: string, label: string) => {
    if (inFlight.current.has(entry.task.id)) return;
    inFlight.current.add(entry.task.id);
    try {
      const outcome = await actions.checkStep(entry.task.id, stepId);
      if (!outcome.ok) {
        toast({ message: fr.today.completeFailed });
        return;
      }
      toast({
        message: fr.today.stepChecked(entry.task.title, label),
        action: {
          onAction: () => {
            void actions.uncheckStep(entry.task.id, stepId);
          },
        },
      });
    } finally {
      inFlight.current.delete(entry.task.id);
    }
  };

  const complete = async (entry: Entry) => {
    if (entry.view.steps.length > 0) {
      const step = entry.currentStep ?? entry.view.steps[0];
      if (step) await checkStep(entry, step.id, step.label);
      return;
    }
    if (inFlight.current.has(entry.task.id)) return;
    inFlight.current.add(entry.task.id);
    try {
      const outcome = await actions.complete(entry.task.id);
      if (!outcome.ok) {
        toast({ message: fr.today.completeFailed });
        return;
      }
      toast({
        message: fr.today.validated(entry.task.title),
        action: {
          onAction: () => {
            void cancelById(entry.task.id, outcome.completionId);
          },
        },
      });
    } finally {
      inFlight.current.delete(entry.task.id);
    }
  };

  const cancel = async (entry: Entry) => {
    if (entry.view.steps.length > 0 && entry.lastStep) {
      const outcome = await actions.uncheckStep(entry.task.id, entry.lastStep.id);
      if (!outcome.ok) toast({ message: fr.today.cancelFailed });
      return;
    }
    const completion = entry.view.todayCompletions.findLast(
      (candidate) => candidate.cancelledAt === null,
    );
    if (!completion) return;
    await cancelById(entry.task.id, completion.id);
  };

  return (
    <>
      <LargeTitle title={fr.today.title} subtitle={formatDayLabel(today)} actions={headerActions} />
      <ScreenContent className="pb-4">
        <SegmentedControl
          label={fr.today.scopeLabel}
          options={fr.today.scope}
          value={scope}
          onValueChange={setScope}
        />
      </ScreenContent>
      <ScreenContent className="flex flex-col gap-6 pb-8">
        {hasSections ? <Summary states={scoped.map((entry) => entry.state)} /> : null}
        <TaskGroup
          title={fr.today.sections.late}
          tone="late"
          entries={late}
          scope={scope}
          members={membersById}
          overdue
          actionLabel={fr.today.complete}
          onAction={(entry) => void complete(entry)}
          onOpen={sheet.show}
        />
        <TaskGroup
          title={fr.today.sections.due}
          count={due.length}
          entries={due}
          scope={scope}
          members={membersById}
          actionLabel={fr.today.complete}
          onAction={(entry) => void complete(entry)}
          onOpen={sheet.show}
        />
        <TaskGroup
          title={fr.today.sections.done}
          count={done.length}
          entries={done}
          scope={scope}
          members={membersById}
          done
          onTitleClick={() => setDoneOpen((open) => !open)}
          expanded={doneOpen}
          actionLabel={fr.today.cancel}
          onAction={(entry) => void cancel(entry)}
          onOpen={sheet.show}
        />
        <TaskGroup
          title={fr.today.sections.tomorrow}
          entries={tomorrow}
          scope={scope}
          members={membersById}
          actionLabel={fr.today.completeEarly}
          onAction={(entry) => void complete(entry)}
          onOpen={sheet.show}
        />
        {!hasSections ? (
          <div className="flex flex-1 items-center justify-center py-10">
            <EmptyState
              emoji={fr.today.empty.emoji}
              title={fr.today.empty.title}
              description={fr.today.empty.description}
            />
          </div>
        ) : null}
      </ScreenContent>
      <TaskSheet />
    </>
  );
}
