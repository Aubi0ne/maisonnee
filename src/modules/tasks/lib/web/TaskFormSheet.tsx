import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, CircleAlert, Plus, Trash2 } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Button } from "../../../../web/components/ui/Button";
import { EmojiPicker } from "../../../../web/components/ui/EmojiPicker";
import { MemberPicker } from "../../../../web/components/ui/MemberPicker";
import { SegmentedControl } from "../../../../web/components/ui/SegmentedControl";
import { Sheet } from "../../../../web/components/ui/Sheet";
import { Skeleton } from "../../../../web/components/ui/Skeleton";
import { Stepper } from "../../../../web/components/ui/Stepper";
import { Switch } from "../../../../web/components/ui/Switch";
import { TextField } from "../../../../web/components/ui/TextField";
import { toast } from "../../../../web/components/ui/Toast";
import { WeekdayPicker } from "../../../../web/components/ui/WeekdayPicker";
import { WeightPicker } from "../../../../web/components/ui/WeightPicker";
import { fr } from "../../../../web/lib/i18n/fr";
import { meQuery } from "../../../auth/web";
import {
  STEP_DELAY_DEFAULT_MINUTES,
  STEP_DELAY_MAX_MINUTES,
  TASK_NOTES_MAX,
  validateTaskDraft,
  type NewTaskInput,
  type Schedule,
  type TaskDraft,
  type TaskInputFailure,
  type TaskKind,
  type TaskMemberView,
  type TaskPatchInput,
  type TasksPayload,
  type TaskView,
  type Trigger,
  type Weekday,
  type Weight,
} from "../../index";
import { tasksQuery, useTaskMutations } from "./queries";
import { useTaskFormSheet } from "./taskFormSheet";

type ScheduleMode = "none" | "weekdays" | "interval";

const fields = fr.taskForm.fields;
const errors = fr.taskForm.errors;

/** Le message d'un refus rattaché à la partie « rythme » du formulaire. */
const MESSAGE_BY_ISSUE: Partial<Record<TaskInputFailure, string>> = {
  schedule_empty: errors.weekdays,
  invalid_weekdays: errors.weekdays,
  invalid_interval: errors.interval,
  invalid_max_delay: errors.maxDelay,
  routine_needs_schedule_or_delay: errors.schedule,
  routine_rule_on_once: errors.schedule,
  due_date_on_routine: errors.schedule,
  step_count_invalid: errors.steps,
  steps_on_once: errors.steps,
  invalid_step_label: errors.stepLabel,
  invalid_step_delay: errors.stepDelay,
};

const scheduleMessage = (issue: TaskInputFailure | undefined): string | undefined =>
  issue === undefined ? undefined : MESSAGE_BY_ISSUE[issue];

/** Les refus d'écriture du serveur, traduits par leur code `snake_case`. */
const MESSAGE_BY_CODE: Record<string, string> = {
  invalid_title: errors.title,
  invalid_notes: errors.notes,
  invalid_emoji: errors.emoji,
  invalid_weight: errors.weight,
  invalid_owner: errors.owner,
  unauthorized: errors.access,
  not_found: fr.taskForm.notFound,
  schedule_empty: errors.weekdays,
  invalid_weekdays: errors.weekdays,
  invalid_interval: errors.interval,
  invalid_max_delay: errors.maxDelay,
  routine_needs_schedule_or_delay: errors.schedule,
  routine_rule_on_once: errors.schedule,
  due_date_on_routine: errors.schedule,
  step_count_invalid: errors.steps,
  steps_on_once: errors.steps,
  invalid_step_label: errors.stepLabel,
  invalid_step_delay: errors.stepDelay,
  invalid_step_owner: errors.stepOwner,
};

const saveMessage = (code: string): string => MESSAGE_BY_CODE[code] ?? errors.fail;

type FormStep = {
  readonly id?: string | undefined;
  readonly label: string;
  readonly ownerId: string;
  readonly delayMinutes: number;
};

type FormState = {
  readonly emoji: string;
  readonly title: string;
  readonly notes: string;
  readonly kind: TaskKind;
  readonly ownerId: string;
  readonly scheduleMode: ScheduleMode;
  readonly weekdays: readonly Weekday[];
  readonly intervalDays: number;
  readonly startDate: string;
  readonly maxDelayEnabled: boolean;
  readonly maxDelayDays: number;
  readonly dueDate: string;
  readonly trigger: Trigger;
  readonly execution: Weight;
  readonly thinking: Weight;
  readonly steps: readonly FormStep[];
};

type Update = <K extends keyof FormState>(key: K, value: FormState[K]) => void;

function newState(meId: string, today: Temporal.PlainDate): FormState {
  return {
    emoji: "🧺",
    title: "",
    notes: "",
    kind: "recurring",
    ownerId: meId,
    scheduleMode: "none",
    weekdays: [],
    intervalDays: 7,
    startDate: today.toString(),
    maxDelayEnabled: false,
    maxDelayDays: 3,
    dueDate: "",
    trigger: "manual",
    execution: 2,
    thinking: 2,
    steps: [],
  };
}

function editState(task: TaskView): FormState {
  const schedule = task.schedule;
  return {
    emoji: task.emoji,
    title: task.title,
    notes: task.notes ?? "",
    kind: task.kind,
    ownerId: task.ownerId,
    scheduleMode: schedule?.kind ?? "none",
    weekdays: schedule?.kind === "weekdays" ? schedule.weekdays : [],
    intervalDays: schedule?.kind === "interval" ? schedule.days : 7,
    startDate: task.startDate,
    maxDelayEnabled: task.maxDelayDays !== null,
    maxDelayDays: task.maxDelayDays ?? 3,
    dueDate: task.dueDate ?? "",
    trigger: task.trigger,
    execution: task.weights.execution,
    thinking: task.weights.thinking,
    steps: task.steps.map((step) => ({
      id: step.id,
      label: step.label,
      ownerId: step.ownerId,
      delayMinutes: step.delayMinutes,
    })),
  };
}

const scheduleOf = (state: FormState): Schedule | undefined => {
  if (state.kind !== "recurring") return undefined;
  if (state.scheduleMode === "weekdays") return { kind: "weekdays", weekdays: state.weekdays };
  if (state.scheduleMode === "interval") return { kind: "interval", days: state.intervalDays };
  return undefined;
};

const draftOf = (state: FormState): TaskDraft => {
  const schedule = scheduleOf(state);
  const dueDate =
    state.kind === "once" && state.dueDate.length > 0
      ? Temporal.PlainDate.from(state.dueDate)
      : undefined;
  const notes = state.notes.trim();
  return {
    title: state.title,
    emoji: state.emoji,
    kind: state.kind,
    weights: { execution: state.execution, thinking: state.thinking },
    ...(notes.length === 0 ? {} : { notes }),
    ...(schedule === undefined ? {} : { schedule }),
    ...(state.kind === "recurring" && state.maxDelayEnabled
      ? { maxDelayDays: state.maxDelayDays }
      : {}),
    ...(dueDate === undefined ? {} : { dueDate }),
    ...(state.kind === "recurring"
      ? {
          steps: state.steps.map((step) => ({
            label: step.label,
            delayMinutes: step.delayMinutes,
          })),
        }
      : {}),
  };
};

const taskBody = (state: FormState): TaskPatchInput => {
  const notes = state.notes.trim();
  const schedule = scheduleOf(state);
  return {
    title: state.title.trim(),
    emoji: state.emoji,
    kind: state.kind,
    ownerId: state.ownerId,
    trigger: state.trigger,
    weights: { execution: state.execution, thinking: state.thinking },
    notes: notes.length === 0 ? null : notes,
    ...(state.kind === "recurring"
      ? {
          schedule: (schedule ?? null) as TaskPatchInput["schedule"],
          // Vide, la date est laissée au serveur : il applique aujourd'hui (jamais `""`, qui est
          // refusé par le contrat avant même d'atteindre la règle métier).
          ...(state.scheduleMode === "interval" && state.startDate.length > 0
            ? { startDate: state.startDate }
            : {}),
          maxDelayDays: state.maxDelayEnabled ? state.maxDelayDays : null,
          steps: state.steps.map((step) => ({
            ...(step.id === undefined ? {} : { id: step.id }),
            label: step.label,
            ownerId: step.ownerId,
            delayMinutes: step.delayMinutes,
          })),
        }
      : { dueDate: state.dueDate.length === 0 ? null : state.dueDate }),
  };
};

const withKind = (state: FormState, kind: TaskKind): FormState => {
  if (kind === state.kind) return state;
  return kind === "once"
    ? { ...state, kind, scheduleMode: "none", maxDelayEnabled: false, steps: [] }
    : { ...state, kind, dueDate: "" };
};

function ErrorLine({ message }: { message: string }) {
  return (
    <p className="flex items-start gap-1.5 px-1 text-footnote text-label">
      <CircleAlert
        aria-hidden="true"
        className="mt-px size-4 shrink-0 text-late"
        strokeWidth={1.75}
      />
      {message}
    </p>
  );
}

type NotesFieldProps = {
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
};

function NotesField({ value, onChange, error }: NotesFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="px-1 text-subhead font-medium text-label">
        {fields.notes}
      </label>
      <textarea
        id={id}
        value={value}
        maxLength={TASK_NOTES_MAX}
        rows={4}
        placeholder={fields.notesPlaceholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-24 w-full resize-y rounded-field bg-surface-2 px-4 py-3 text-body text-label placeholder:text-label-3 aria-invalid:ring-2 aria-invalid:ring-late aria-invalid:ring-inset"
      />
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 px-1 text-footnote text-label">
          <CircleAlert
            aria-hidden="true"
            className="mt-px size-4 shrink-0 text-late"
            strokeWidth={1.75}
          />
          {error}
        </p>
      ) : null}
      <p className="px-1 text-right text-footnote text-label-2 tabular-nums">
        {value.length}/{TASK_NOTES_MAX}
      </p>
    </div>
  );
}

function TypeSection({
  editing,
  kind,
  onKindChange,
}: {
  editing: boolean;
  kind: TaskKind;
  onKindChange: (kind: TaskKind) => void;
}) {
  if (editing) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="px-1 text-subhead font-medium text-label">{fields.type}</span>
      <SegmentedControl
        label={fields.type}
        options={fields.kind}
        value={kind}
        onValueChange={onKindChange}
      />
    </div>
  );
}

function OwnerSection({
  members,
  ownerId,
  onOwnerChange,
}: {
  members: readonly TaskMemberView[];
  ownerId: string;
  onOwnerChange: (memberId: string) => void;
}) {
  const options = members.map((member) => ({
    id: member.id,
    name: member.name,
    tint: member.tint,
    ...(member.avatar === null ? {} : { emoji: member.avatar }),
  }));
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-subhead font-medium text-label">{fields.owner}</span>
      <MemberPicker
        label={fields.owner}
        members={options}
        value={ownerId}
        onValueChange={onOwnerChange}
      />
      <p className="px-1 text-footnote text-label-2">{fields.ownerHelp}</p>
    </div>
  );
}

const LESSIVE_STEPS: readonly Omit<FormStep, "ownerId">[] = [
  { label: "Corbeille → machine", delayMinutes: 0 },
  { label: "Étendre", delayMinutes: 120 },
  { label: "Ranger", delayMinutes: 1440 },
];

const templateSteps = (ownerId: string): readonly FormStep[] =>
  LESSIVE_STEPS.map((step) => ({
    label: step.label,
    delayMinutes: step.delayMinutes,
    ownerId,
  }));

const clampDelay = (minutes: number): number =>
  Math.min(Math.max(0, Math.round(minutes)), STEP_DELAY_MAX_MINUTES);

function StepsEditor({
  state,
  update,
  editing,
  members,
}: {
  state: FormState;
  update: Update;
  editing: boolean;
  members: readonly TaskMemberView[];
}) {
  const options = members.map((member) => ({
    id: member.id,
    name: member.name,
    tint: member.tint,
    ...(member.avatar === null ? {} : { emoji: member.avatar }),
  }));
  const setStep = (index: number, patch: Partial<FormStep>) => {
    update(
      "steps",
      state.steps.map((step, position) => (position === index ? { ...step, ...patch } : step)),
    );
  };
  const move = (index: number, offset: -1 | 1) => {
    const target = index + offset;
    if (target < 0 || target >= state.steps.length) return;
    const next = [...state.steps];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    update("steps", next);
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-subhead font-medium text-label">{fields.steps}</span>
        {editing ? null : (
          <Button
            type="button"
            variant="plain"
            className="h-11 px-3 text-subhead"
            onClick={() => update("steps", templateSteps(state.ownerId))}
          >
            {fields.lessiveTemplate}
          </Button>
        )}
      </div>
      <p className="px-1 text-footnote text-label-2">{fields.stepsHelp}</p>
      {state.steps.map((step, index) => {
        const days = clampDelay(step.delayMinutes) / 1440;
        return (
          <div
            key={step.id ?? `new-${index}`}
            className="flex flex-col gap-2 rounded-row bg-surface p-3"
          >
            <div className="flex items-start gap-2">
              <TextField
                label={`${fields.stepLabel} ${index + 1}`}
                value={step.label}
                onChange={(event) => setStep(index, { label: event.target.value })}
                placeholder={fields.stepLabelPlaceholder}
                maxLength={80}
                showCounter
                className="min-w-0 flex-1"
              />
              <div className="flex flex-col gap-1 pt-6">
                <Button
                  type="button"
                  variant="plain"
                  className="size-11 px-0"
                  aria-label={fields.moveUp(step.label || `${index + 1}`)}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ChevronUp aria-hidden="true" className="size-5" strokeWidth={1.75} />
                </Button>
                <Button
                  type="button"
                  variant="plain"
                  className="size-11 px-0"
                  aria-label={fields.moveDown(step.label || `${index + 1}`)}
                  disabled={index === state.steps.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ChevronDown aria-hidden="true" className="size-5" strokeWidth={1.75} />
                </Button>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-subhead font-medium text-label">{fields.stepOwner}</span>
              <MemberPicker
                label={`${fields.stepOwner} ${index + 1}`}
                members={options}
                value={step.ownerId}
                onValueChange={(ownerId) => setStep(index, { ownerId })}
              />
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-subhead font-medium text-label">{fields.stepDelay}</span>
              <div className="flex flex-wrap gap-2">
                {fields.delayPresets.map((preset) => (
                  <Button
                    key={preset.value}
                    type="button"
                    variant={step.delayMinutes === preset.value ? "secondary" : "plain"}
                    className="h-11 px-3 text-subhead"
                    aria-pressed={step.delayMinutes === preset.value}
                    onClick={() => setStep(index, { delayMinutes: preset.value })}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
              <TextField
                label={fields.delayCustom}
                type="number"
                min={0}
                max={7}
                step={0.5}
                value={String(days)}
                onChange={(event) => {
                  const parsed = Number(event.target.value);
                  setStep(index, {
                    delayMinutes: clampDelay(Number.isFinite(parsed) ? parsed * 1440 : 0),
                  });
                }}
                className="max-w-40"
              />
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="plain"
                className="h-11 px-3 text-subhead text-late"
                aria-label={fields.removeStep(step.label || `${index + 1}`)}
                onClick={() =>
                  update(
                    "steps",
                    state.steps.filter((_, position) => position !== index),
                  )
                }
              >
                <Trash2 aria-hidden="true" className="mr-1 size-4" strokeWidth={1.75} />
                {fields.removeStep(step.label || `${index + 1}`)}
              </Button>
            </div>
          </div>
        );
      })}
      <Button
        type="button"
        variant="secondary"
        className="h-11"
        onClick={() =>
          update("steps", [
            ...state.steps,
            {
              label: "",
              ownerId: state.ownerId,
              delayMinutes: state.steps.length === 0 ? 0 : STEP_DELAY_DEFAULT_MINUTES,
            },
          ])
        }
      >
        <Plus aria-hidden="true" className="mr-1 size-4" strokeWidth={1.75} />
        {fields.addStep}
      </Button>
    </div>
  );
}

function RoutineFields({
  state,
  update,
  onScheduleModeChange,
  issue,
}: {
  state: FormState;
  update: Update;
  onScheduleModeChange: (mode: ScheduleMode) => void;
  issue: TaskInputFailure | undefined;
}) {
  const message = scheduleMessage(issue);
  return (
    <div className="flex flex-col gap-3">
      <span className="text-subhead font-medium text-label">{fields.schedule}</span>
      <SegmentedControl
        label={fields.schedule}
        options={fields.scheduleModes}
        value={state.scheduleMode}
        onValueChange={onScheduleModeChange}
      />
      {state.scheduleMode === "weekdays" ? (
        <WeekdayPicker
          value={state.weekdays}
          onValueChange={(weekdays) => update("weekdays", weekdays)}
        />
      ) : null}
      {state.scheduleMode === "interval" ? (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="px-1 text-subhead font-medium text-label">{fields.interval}</span>
            <Stepper
              label={fields.interval}
              value={state.intervalDays}
              onValueChange={(days) => update("intervalDays", days)}
              min={1}
              max={365}
              format={fields.intervalUnit}
            />
          </div>
          <TextField
            label={fields.startDate}
            type="date"
            value={state.startDate}
            onChange={(event) => update("startDate", event.target.value)}
            className="min-w-40 flex-1"
          />
        </div>
      ) : null}
      <label className="flex min-h-11 items-center justify-between gap-3 rounded-row bg-surface px-4">
        <span className="text-body text-label">{fields.maxDelayToggle}</span>
        <Switch
          checked={state.maxDelayEnabled}
          onCheckedChange={(enabled) => update("maxDelayEnabled", enabled)}
        />
      </label>
      {state.maxDelayEnabled ? (
        <Stepper
          label={fields.maxDelay}
          value={state.maxDelayDays}
          onValueChange={(days) => update("maxDelayDays", days)}
          min={1}
          max={365}
          format={fields.maxDelayUnit}
        />
      ) : null}
      {message ? <ErrorLine message={message} /> : null}
    </div>
  );
}

function TimingSection({
  state,
  update,
  onScheduleModeChange,
  issue,
}: {
  state: FormState;
  update: Update;
  onScheduleModeChange: (mode: ScheduleMode) => void;
  issue: TaskInputFailure | undefined;
}) {
  if (state.kind === "recurring") {
    return (
      <RoutineFields
        state={state}
        update={update}
        onScheduleModeChange={onScheduleModeChange}
        issue={issue}
      />
    );
  }
  return (
    <TextField
      label={fields.dueDate}
      type="date"
      value={state.dueDate}
      onChange={(event) => update("dueDate", event.target.value)}
      help={fields.dueDateHelp}
    />
  );
}

function TriggerSection({
  trigger,
  onChange,
}: {
  trigger: Trigger;
  onChange: (trigger: Trigger) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-subhead font-medium text-label">{fields.trigger}</span>
      <SegmentedControl
        label={fields.trigger}
        options={fields.triggerOptions}
        value={trigger}
        onValueChange={onChange}
      />
      <p className="px-1 text-footnote text-label-2">{fields.triggerHelp}</p>
    </div>
  );
}

function WeightsSection({
  execution,
  thinking,
  onExecutionChange,
  onThinkingChange,
}: {
  execution: Weight;
  thinking: Weight;
  onExecutionChange: (weight: Weight) => void;
  onThinkingChange: (weight: Weight) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="px-1 text-subhead font-medium text-label">{fr.weights.execution}</span>
        <WeightPicker
          label={fr.weights.execution}
          value={execution}
          onValueChange={onExecutionChange}
        />
        <p className="px-1 text-footnote text-label-2">{fr.weights.executionHelp}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="px-1 text-subhead font-medium text-label">{fr.weights.thinking}</span>
        <WeightPicker
          label={fr.weights.thinking}
          value={thinking}
          onValueChange={onThinkingChange}
        />
        <p className="px-1 text-footnote text-label-2">{fr.weights.thinkingHelp}</p>
      </div>
    </div>
  );
}

type TaskFormProps = {
  task: TaskView | undefined;
  members: readonly TaskMemberView[];
  meId: string;
  today: Temporal.PlainDate;
  onDone: () => void;
};

/** Le formulaire lui-même, remonté à chaque ouverture (`key` côté hôte). */
function TaskForm({ task, members, meId, today, onDone }: TaskFormProps) {
  const editing = task !== undefined;
  const mutations = useTaskMutations();
  const [state, setState] = useState<FormState>(() =>
    task === undefined ? newState(meId, today) : editState(task),
  );
  const [issue, setIssue] = useState<TaskInputFailure | undefined>();
  const [saveFailed, setSaveFailed] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const update: Update = (key, value) => {
    setState((current) => ({ ...current, [key]: value }));
    setIssue(undefined);
    setSaveFailed(undefined);
  };

  const changeKind = (kind: TaskKind) => {
    setState((current) => withKind(current, kind));
    setIssue(undefined);
    setSaveFailed(undefined);
  };

  // Vers l'intervalle, la date de départ est aujourd'hui : une valeur héritée d'un autre rythme
  // n'a plus de sens et ferait démarrer la série à une date arbitraire.
  const changeScheduleMode = (mode: ScheduleMode) => {
    setState((current) =>
      mode === "interval" && current.scheduleMode !== "interval"
        ? { ...current, scheduleMode: mode, startDate: today.toString() }
        : { ...current, scheduleMode: mode },
    );
    setIssue(undefined);
    setSaveFailed(undefined);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problem = validateTaskDraft(draftOf(state));
    setIssue(problem);
    setSaveFailed(undefined);
    if (problem) return;

    setSaving(true);
    const body = taskBody(state);
    const outcome = editing
      ? await mutations.update(task.id, body)
      : await mutations.create(body as NewTaskInput);
    setSaving(false);
    if (!outcome.ok) {
      setSaveFailed(saveMessage(outcome.code));
      return;
    }
    toast({ message: fr.taskForm.saved });
    onDone();
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-6 pt-2 pb-6"
    >
      <div className="flex flex-wrap items-start gap-3">
        <EmojiPicker
          value={state.emoji}
          onValueChange={(emoji) => update("emoji", emoji)}
          {...(issue === "invalid_emoji" ? { error: errors.emoji } : {})}
        />
        <TextField
          label={fields.title}
          value={state.title}
          onChange={(event) => update("title", event.target.value)}
          placeholder={fields.titlePlaceholder}
          help={fields.titleHelp}
          maxLength={80}
          showCounter
          autoComplete="off"
          className="min-w-0 flex-1"
          {...(issue === "invalid_title" ? { error: errors.title } : {})}
        />
      </div>

      <TypeSection editing={editing} kind={state.kind} onKindChange={changeKind} />
      <OwnerSection
        members={members}
        ownerId={state.ownerId}
        onOwnerChange={(ownerId) => update("ownerId", ownerId)}
      />
      {state.kind === "recurring" ? (
        <StepsEditor state={state} update={update} editing={editing} members={members} />
      ) : null}
      <TimingSection
        state={state}
        update={update}
        onScheduleModeChange={changeScheduleMode}
        issue={issue}
      />
      <TriggerSection trigger={state.trigger} onChange={(trigger) => update("trigger", trigger)} />
      <WeightsSection
        execution={state.execution}
        thinking={state.thinking}
        onExecutionChange={(execution) => update("execution", execution)}
        onThinkingChange={(thinking) => update("thinking", thinking)}
      />
      <NotesField
        value={state.notes}
        onChange={(notes) => update("notes", notes)}
        error={issue === "invalid_notes" ? errors.notes : undefined}
      />

      {saveFailed ? (
        <p role="alert" className="flex items-start gap-1.5 px-1 text-footnote text-label">
          <CircleAlert
            aria-hidden="true"
            className="mt-px size-4 shrink-0 text-late"
            strokeWidth={1.75}
          />
          {saveFailed}
        </p>
      ) : null}

      <Button type="submit" loading={saving} className="w-full">
        {saving ? fr.taskForm.saving : fr.taskForm.save}
      </Button>
    </form>
  );
}

const editingTarget = (target: string | undefined): string | undefined =>
  target === undefined || target === "nouvelle" ? undefined : target;

/**
 * La sheet de création/édition, montée une fois par la coquille de l'app : `?tache=nouvelle` ou
 * `?tache=<id>`. Les membres proposés sont les actifs du foyer ; le type n'est pas modifiable après
 * création.
 */
type TaskFormBodyProps = {
  target: string | undefined;
  editingId: string | undefined;
  onDone: () => void;
};

type TaskFormLoadedProps = {
  data: TasksPayload;
  meId: string;
  target: string | undefined;
  editingId: string | undefined;
  onDone: () => void;
};

function TaskFormLoaded({ data, meId, target, editingId, onDone }: TaskFormLoadedProps) {
  const task =
    editingId === undefined ? undefined : data.tasks.find((entry) => entry.id === editingId);
  if (editingId !== undefined && task === undefined) {
    return (
      <p role="alert" className="py-8 text-center text-subhead text-label-2">
        {fr.taskForm.notFound}
      </p>
    );
  }
  return (
    <TaskForm
      key={`${target}-${task?.id ?? "new"}`}
      task={task}
      members={data.members.filter((member) => !member.removed)}
      meId={meId}
      today={Temporal.PlainDate.from(data.today)}
      onDone={onDone}
    />
  );
}

/**
 * Le contenu de la sheet selon l'état des requêtes : squelette pendant le chargement, erreur avec
 * « Réessayer » si l'une échoue, « tâche introuvable » si l'URL pointe vers une tâche absente.
 */
function TaskFormBody({ target, editingId, onDone }: TaskFormBodyProps) {
  const meResult = useQuery(meQuery);
  const tasks = useQuery(tasksQuery);

  if (tasks.isPending || meResult.isPending) {
    return <Skeleton className="mt-2 h-64 w-full rounded-row" />;
  }
  if (tasks.isError || meResult.isError || meResult.data == null) {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <p role="alert" className="text-subhead text-label-2">
          {fr.taskForm.loadFailed}
        </p>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            void tasks.refetch();
            void meResult.refetch();
          }}
        >
          {fr.taskForm.retry}
        </Button>
      </div>
    );
  }
  if (tasks.data === undefined) {
    return <Skeleton className="mt-2 h-64 w-full rounded-row" />;
  }
  return (
    <TaskFormLoaded
      data={tasks.data}
      meId={meResult.data.member.id}
      target={target}
      editingId={editingId}
      onDone={onDone}
    />
  );
}

export function TaskFormHost() {
  const form = useTaskFormSheet();
  const editingId = editingTarget(form.target);
  const title = editingId === undefined ? fr.taskForm.createTitle : fr.taskForm.editTitle;

  return (
    <Sheet
      open={form.open}
      onOpenChange={(open) => {
        if (!open) form.close();
      }}
      title={title}
      detents={["large"]}
    >
      <TaskFormBody target={form.target} editingId={editingId} onDone={form.close} />
    </Sheet>
  );
}
