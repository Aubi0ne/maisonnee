import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Avatar } from "../../../../web/components/ui/Avatar";
import { Button } from "../../../../web/components/ui/Button";
import { ConfirmDialog } from "../../../../web/components/ui/ConfirmDialog";
import { ListRow, ListSection } from "../../../../web/components/ui/ListSection";
import { Sheet } from "../../../../web/components/ui/Sheet";
import { Skeleton } from "../../../../web/components/ui/Skeleton";
import { toast } from "../../../../web/components/ui/Toast";
import { cn } from "../../../../web/lib/cn";
import { fr } from "../../../../web/lib/i18n/fr";
import {
  describeDelay,
  describeDueDate,
  describeSchedule,
  describeStepDelay,
  formatActivityTime,
  taskStateFromView,
  type ActivityEntryView,
  type TaskMemberView,
  type StepView,
  type TasksPayload,
  type TaskView,
} from "../../index";
import { tasksQuery, useTaskActions } from "./queries";
import { useTaskSheet } from "./taskSheet";
import { taskActivityQuery, useTaskLifecycle } from "./taskSheetQueries";

const text = fr.taskSheet;

/**
 * La fiche tâche (`?fiche=<id>`, ouverte depuis Aujourd'hui et Tâches) : détails, notes, règle,
 * activité récente et actions Valider / Annuler la validation du jour, Modifier (le formulaire de
 * tâche), Supprimer (restaurable par le toast « Annuler »).
 */
export function TaskSheet() {
  const sheet = useTaskSheet();
  const tasks = useQuery(tasksQuery);
  const view = tasks.data?.tasks.find((task) => task.id === sheet.taskId);
  // La dernière tâche affichée reste visible pendant la sortie de la sheet (après suppression).
  const [shown, setShown] = useState<TaskView>();
  if (view && view !== shown) setShown(view);
  const task = view ?? (sheet.taskId === undefined ? shown : undefined);

  return (
    <Sheet
      open={sheet.taskId !== undefined}
      onOpenChange={(open) => {
        if (!open) sheet.close();
      }}
      title={text.title}
      closeLabel={text.close}
      confirm={{
        label: text.edit,
        disabled: task === undefined,
        onConfirm: () => {
          if (task) sheet.edit(task.id);
        },
      }}
    >
      {task && tasks.data ? (
        <TaskSheetContent payload={tasks.data} task={task} onDeleted={sheet.close} />
      ) : tasks.isError ? (
        <p role="alert" className="pt-4 text-center text-subhead text-label-2">
          {text.loadFailed}
        </p>
      ) : tasks.isSuccess ? (
        <p role="alert" className="pt-4 text-center text-subhead text-label-2">
          {text.notFound}
        </p>
      ) : (
        <Skeleton className="mt-2 h-48 w-full rounded-row" />
      )}
    </Sheet>
  );
}

type ContentProps = {
  payload: TasksPayload;
  task: TaskView;
  onDeleted: () => void;
};

function TaskSheetContent({ payload, task, onDeleted }: ContentProps) {
  const actions = useTaskActions();
  const lifecycle = useTaskLifecycle();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const today = Temporal.PlainDate.from(payload.today);
  const names = new Map(payload.members.map((member) => [member.id, member.name]));
  const state = taskStateFromView(
    task,
    today,
    payload.timeZone,
    names,
    Temporal.Instant.from(payload.now),
  );
  const owner = payload.members.find((member) => member.id === task.ownerId);
  const todayCompletion = task.todayCompletions.findLast((entry) => entry.cancelledAt === null);
  const finished = task.kind === "once" && task.lastCompletion !== null;

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  const cancel = (completionId: string) =>
    run(async () => {
      const outcome = await actions.cancel(task.id, completionId);
      if (!outcome.ok) toast({ message: fr.today.cancelFailed });
    });

  const currentStep =
    task.steps.find((step) => step.id === task.cycle?.currentStepId) ?? task.steps[0];
  const lastStep = task.steps.at(-1);

  const complete = () =>
    run(async () => {
      if (currentStep) {
        const outcome = await actions.checkStep(task.id, currentStep.id);
        if (!outcome.ok) {
          toast({ message: text.stepCheckFailed });
          return;
        }
        toast({
          message: fr.today.stepChecked(task.title, currentStep.label),
          action: { onAction: () => void actions.uncheckStep(task.id, currentStep.id) },
        });
        return;
      }
      const outcome = await actions.complete(task.id);
      if (!outcome.ok) {
        toast({ message: fr.today.completeFailed });
        return;
      }
      toast({
        message: fr.today.validated(task.title),
        action: { onAction: () => void actions.cancel(task.id, outcome.completionId) },
      });
    });

  const remove = () =>
    run(async () => {
      const outcome = await lifecycle.remove(task.id);
      if (!outcome.ok) {
        toast({ message: text.deleteFailed });
        return;
      }
      onDeleted();
      toast({
        message: text.deleted,
        action: {
          onAction: () => {
            void lifecycle.restore(task.id).then((restored) => {
              if (!restored.ok) toast({ message: text.restoreFailed });
            });
          },
        },
      });
    });

  return (
    <div className="flex flex-col gap-6 pt-2">
      <div className="flex flex-col items-center gap-2 text-center">
        <span aria-hidden="true" className="text-large-title">
          {task.emoji}
        </span>
        <h2 className="text-title-3 font-semibold break-words">{task.title}</h2>
        <p className={cn("text-subhead", state.isOverdue ? "text-late" : "text-label-2")}>
          {state.reason}
        </p>
        {owner ? (
          <p className="flex items-center gap-1.5 text-subhead text-label-2">
            <Avatar
              name={owner.name}
              tint={owner.tint}
              emoji={owner.avatar ?? undefined}
              size={24}
            />
            <span>
              {owner.name} · {text.trigger[task.trigger]}
            </span>
          </p>
        ) : null}
      </div>

      {task.notes ? (
        <ListSection title={text.notes}>
          <ListRow className="text-subhead whitespace-pre-line break-words text-label">
            {task.notes}
          </ListRow>
        </ListSection>
      ) : null}
      {task.steps.length > 0 ? (
        <StepsSection
          payload={payload}
          task={task}
          state={state}
          today={today}
          busy={busy}
          onToggle={(step, checked) =>
            void run(async () => {
              const outcome = checked
                ? await actions.uncheckStep(task.id, step.id)
                : await actions.checkStep(task.id, step.id);
              if (!outcome.ok) {
                toast({ message: checked ? text.stepUncheckFailed : text.stepCheckFailed });
              }
            })
          }
        />
      ) : null}
      <RuleSection task={task} today={today} />
      <ActivitySection taskId={task.id} busy={busy} onCancel={(id) => void cancel(id)} />

      <div className="flex flex-col gap-2">
        {todayCompletion ? (
          <Button
            variant="secondary"
            loading={busy}
            onClick={() =>
              void run(async () => {
                if (!lastStep) return void cancel(todayCompletion.id);
                const outcome = await actions.uncheckStep(task.id, lastStep.id);
                if (!outcome.ok) toast({ message: text.stepUncheckFailed });
              })
            }
          >
            {text.cancelToday}
          </Button>
        ) : finished ? null : (
          <Button loading={busy} onClick={() => void complete()}>
            {text.complete}
          </Button>
        )}
        <Button variant="plain" className="text-late" onClick={() => setConfirming(true)}>
          {text.delete}
        </Button>
      </div>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={text.deleteTitle(task.title)}
        description={text.deleteDescription}
        confirmLabel={text.deleteConfirm}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

const stepCircleClass = (checked: boolean, current: boolean, late: boolean): string => {
  if (checked) return "border-done bg-done text-on-accent";
  return current && late ? "border-late" : "border-label-2";
};

const stepLabelClass = (checked: boolean, current: boolean): string =>
  cn(
    "block text-subhead break-words",
    checked ? "font-medium text-label-2 line-through decoration-label-3" : "text-label",
    current && !checked ? "font-semibold" : "",
  );

const stepMetaClass = (current: boolean, late: boolean, checked: boolean): string =>
  cn(
    "block text-footnote break-words tabular-nums",
    current && late && !checked ? "text-late" : "text-label-2",
  );

function stepMeta(
  step: StepView,
  active: TaskView["stepChecks"][number] | undefined,
  previous: StepView | undefined,
  current: boolean,
  stateReason: string,
  today: Temporal.PlainDate,
  timeZone: string,
): string {
  if (active) {
    return text.stepDoneAt(
      formatActivityTime(Temporal.Instant.from(active.checkedAt), today, timeZone),
    );
  }
  if (current) return stateReason;
  return previous
    ? text.stepAfter(previous.label, describeStepDelay(step.delayMinutes))
    : text.stepFirst;
}

function StepRow({
  step,
  active,
  previous,
  current,
  late,
  stateReason,
  owner,
  today,
  timeZone,
  busy,
  onToggle,
}: {
  step: StepView;
  active: TaskView["stepChecks"][number] | undefined;
  previous: StepView | undefined;
  current: boolean;
  late: boolean;
  stateReason: string;
  owner: TaskMemberView | undefined;
  today: Temporal.PlainDate;
  timeZone: string;
  busy: boolean;
  onToggle: (step: StepView, checked: boolean) => void;
}) {
  const checked = active !== undefined;
  return (
    <ListRow className="gap-3">
      <button
        type="button"
        aria-label={checked ? text.stepUncheck(step.label) : text.stepCheck(step.label)}
        aria-pressed={checked}
        disabled={busy}
        onClick={() => onToggle(step, checked)}
        className="flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex size-7 items-center justify-center rounded-full border-2",
            stepCircleClass(checked, current, late),
          )}
        >
          {checked ? <Check className="size-4" strokeWidth={2} /> : null}
        </span>
      </button>
      <span className="min-w-0 flex-1">
        <span className={stepLabelClass(checked, current)}>{step.label}</span>
        <span className={stepMetaClass(current, late, checked)}>
          {stepMeta(step, active, previous, current, stateReason, today, timeZone)}
        </span>
      </span>
      {owner ? (
        <Avatar name={owner.name} tint={owner.tint} emoji={owner.avatar ?? undefined} size={24} />
      ) : null}
    </ListRow>
  );
}

function StepsSection({
  payload,
  task,
  state,
  today,
  busy,
  onToggle,
}: {
  payload: TasksPayload;
  task: TaskView;
  state: ReturnType<typeof taskStateFromView>;
  today: Temporal.PlainDate;
  busy: boolean;
  onToggle: (step: StepView, checked: boolean) => void;
}) {
  const members = new Map(payload.members.map((member) => [member.id, member]));
  const currentId = task.cycle?.completed ? undefined : task.cycle?.currentStepId;
  return (
    <ListSection
      title={`${text.steps} · ${text.stepCount(task.cycle?.done ?? 0, task.steps.length)}`}
    >
      {task.steps.map((step, index) => (
        <StepRow
          key={step.id}
          step={step}
          active={task.stepChecks.findLast(
            (check) => check.stepId === step.id && check.uncheckedAt === null,
          )}
          previous={task.steps[index - 1]}
          current={step.id === currentId}
          late={task.cycle?.isLate ?? false}
          stateReason={state.reason}
          owner={members.get(step.ownerId)}
          today={today}
          timeZone={payload.timeZone}
          busy={busy}
          onToggle={onToggle}
        />
      ))}
    </ListSection>
  );
}

function WeightDots({ value }: { value: number }) {
  return (
    <span role="img" aria-label={text.weight(value)} className="flex gap-1">
      {[1, 2, 3].map((level) => (
        <span
          key={level}
          className={cn("size-2 rounded-full", level <= value ? "bg-accent" : "bg-surface-3")}
        />
      ))}
    </span>
  );
}

function RuleRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ListRow className="justify-between">
      <span>{label}</span>
      <span className="text-right text-label-2">{children}</span>
    </ListRow>
  );
}

function RuleSection({ task, today }: { task: TaskView; today: Temporal.PlainDate }) {
  return (
    <ListSection title={text.rule}>
      {task.schedule ? (
        <RuleRow label={text.schedule}>{describeSchedule(task.schedule)}</RuleRow>
      ) : null}
      {task.maxDelayDays === null ? null : (
        <RuleRow label={text.maxDelay}>{describeDelay(task.maxDelayDays)}</RuleRow>
      )}
      {task.kind === "once" ? (
        <RuleRow label={text.dueDate}>
          {task.dueDate
            ? describeDueDate(Temporal.PlainDate.from(task.dueDate), today)
            : text.noDueDate}
        </RuleRow>
      ) : null}
      <RuleRow label={text.execution}>
        <WeightDots value={task.weights.execution} />
      </RuleRow>
      <RuleRow label={text.thinking}>
        <WeightDots value={task.weights.thinking} />
      </RuleRow>
    </ListSection>
  );
}

const memberName = (member: TaskMemberView) =>
  member.removed ? `${member.name} (${text.formerMember})` : member.name;

function ActivityRow({
  entry,
  today,
  timeZone,
  busy,
  onCancel,
}: {
  entry: ActivityEntryView;
  today: Temporal.PlainDate;
  timeZone: string;
  busy: boolean;
  onCancel: (completionId: string) => void;
}) {
  const time = formatActivityTime(Temporal.Instant.from(entry.completedAt), today, timeZone);
  const cancelled = entry.cancelledAt !== null;
  const label = [
    text.validatedBy(memberName(entry.completedBy)),
    ...(entry.isHelp ? [text.help] : []),
  ].join(" · ");
  return (
    <ListRow className="gap-3">
      <Avatar
        name={entry.completedBy.name}
        tint={entry.completedBy.tint}
        emoji={entry.completedBy.avatar ?? undefined}
        size={24}
      />
      <span className="min-w-0 flex-1">
        <span
          data-cancelled={cancelled || undefined}
          className={cn(
            "block text-subhead break-words",
            cancelled ? "text-label-2 line-through decoration-label-3" : "text-label",
          )}
        >
          {label}
        </span>
        <span className="block text-footnote text-label-2 tabular-nums">
          {time}
          {entry.cancelledBy ? ` · ${text.cancelledBy(memberName(entry.cancelledBy))}` : null}
        </span>
      </span>
      {entry.cancellable ? (
        <Button
          variant="plain"
          className="h-11 px-2 text-subhead"
          aria-label={text.cancelEntryLabel(time)}
          disabled={busy}
          onClick={() => onCancel(entry.id)}
        >
          {text.cancelEntry}
        </Button>
      ) : null}
    </ListRow>
  );
}

function ActivitySection({
  taskId,
  busy,
  onCancel,
}: {
  taskId: string;
  busy: boolean;
  onCancel: (completionId: string) => void;
}) {
  const activity = useQuery(taskActivityQuery(taskId));
  if (activity.isPending) {
    return <Skeleton className="h-24 w-full rounded-row" />;
  }
  if (activity.isError) {
    return (
      <ListSection title={text.activity}>
        <ListRow className="justify-between text-subhead text-label-2">
          <span>{text.activityFailed}</span>
          <Button variant="plain" className="h-11 px-2" onClick={() => void activity.refetch()}>
            {fr.taskList.retry}
          </Button>
        </ListRow>
      </ListSection>
    );
  }
  const today = Temporal.PlainDate.from(activity.data.today);
  return (
    <ListSection title={text.activity}>
      {activity.data.entries.length === 0 ? (
        <ListRow className="text-subhead text-label-2">{text.activityEmpty}</ListRow>
      ) : (
        activity.data.entries.map((entry) => (
          <ActivityRow
            key={entry.id}
            entry={entry}
            today={today}
            timeZone={activity.data.timeZone}
            busy={busy}
            onCancel={onCancel}
          />
        ))
      )}
    </ListSection>
  );
}
