import { useState } from "react";
import type { Weekday, Weight } from "../../../modules/tasks";
import { Button } from "../../components/ui/Button";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { EmojiPicker } from "../../components/ui/EmojiPicker";
import { ListRow, ListSection } from "../../components/ui/ListSection";
import { MemberPicker } from "../../components/ui/MemberPicker";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { Sheet, type SheetDetent } from "../../components/ui/Sheet";
import { Stepper } from "../../components/ui/Stepper";
import { Switch } from "../../components/ui/Switch";
import { TextField } from "../../components/ui/TextField";
import { deviceTimeZone, TimeZonePicker } from "../../components/ui/TimeZonePicker";
import { toast } from "../../components/ui/Toast";
import { WeekdayPicker } from "../../components/ui/WeekdayPicker";
import { WeightPicker } from "../../components/ui/WeightPicker";
import type { MemberTint } from "../../components/ui/Avatar";
import { fr } from "../../lib/i18n/fr";

const t = fr.catalogue;

/** Champs : normal avec aide, en erreur, avec compteur. */
export function FieldsSection() {
  return (
    <ListSection title={t.sections.fields}>
      <ListRow className="flex-col items-stretch gap-5 py-4">
        <TextField
          label={t.fields.name.label}
          placeholder={t.fields.name.placeholder}
          help={t.fields.name.help}
        />
        <TextField
          label={t.fields.error.label}
          defaultValue={t.fields.error.value}
          error={t.fields.error.error}
        />
        <TextField
          label={t.fields.counter.label}
          defaultValue={t.fields.counter.value}
          help={t.fields.counter.help}
          maxLength={40}
          showCounter
        />
      </ListRow>
    </ListSection>
  );
}

/** Interrupteurs : activé, désactivé, indisponible (activé et non). */
export function SwitchesSection() {
  const rows = [
    { label: t.switches.on, defaultChecked: true, disabled: false },
    { label: t.switches.off, defaultChecked: false, disabled: false },
    { label: t.switches.disabledOn, defaultChecked: true, disabled: true },
    { label: t.switches.disabledOff, defaultChecked: false, disabled: true },
  ];
  return (
    <ListSection title={t.sections.switches} footer={t.sections.switchesFooter}>
      {rows.map((row) => (
        <ListRow key={row.label} className="py-0">
          <label className="flex flex-1 items-center gap-3 py-0.5">
            <span className="flex-1">{row.label}</span>
            <Switch defaultChecked={row.defaultChecked} disabled={row.disabled} />
          </label>
        </ListRow>
      ))}
    </ListSection>
  );
}

/** Moi / Foyer ; Mois / Semaine / Jour. */
export function SegmentedSection() {
  const [scope, setScope] = useState<"me" | "household">("me");
  const [view, setView] = useState<"month" | "week" | "day">("week");
  return (
    <ListSection title={t.sections.segmented} footer={t.sections.segmentedFooter}>
      <ListRow className="flex-col items-stretch gap-4 py-4">
        <SegmentedControl
          label={t.segmented.scopeLabel}
          options={t.segmented.scope}
          value={scope}
          onValueChange={setScope}
        />
        <SegmentedControl
          label={t.segmented.viewLabel}
          options={t.segmented.view}
          value={view}
          onValueChange={setView}
        />
      </ListRow>
    </ListSection>
  );
}

/** Sheet aux crans moyen et grand. */
export function SheetSection() {
  const [detent, setDetent] = useState<SheetDetent | null>(null);
  return (
    <ListSection title={t.sections.sheet} footer={t.sections.sheetFooter}>
      <ListRow className="flex-col items-stretch gap-2">
        <Button variant="secondary" onClick={() => setDetent("medium")}>
          {t.sheet.openMedium}
        </Button>
        <Button variant="secondary" onClick={() => setDetent("large")}>
          {t.sheet.openLarge}
        </Button>
      </ListRow>
      <Sheet
        open={detent !== null}
        onOpenChange={(open) => {
          if (!open) setDetent(null);
        }}
        title={t.sheet.title}
        detents={detent === "large" ? ["large"] : ["medium", "large"]}
        confirm={{ label: t.sheet.confirm, onConfirm: () => toast({ message: t.sheet.saved }) }}
      >
        <div className="flex flex-col gap-6 pt-2">
          <p className="px-4 text-subhead text-label-2">{t.sheet.intro}</p>
          <ListSection>
            {t.sheet.rows.map((row) => (
              <ListRow key={row.label} className="justify-between">
                {row.label}
                <span className="text-label-2">{row.value}</span>
              </ListRow>
            ))}
          </ListSection>
        </div>
      </Sheet>
    </ListSection>
  );
}

/** Toast avec action « Annuler » (qui défait vraiment la validation) et toast simple. */
export function ToastSection() {
  const [done, setDone] = useState(false);
  return (
    <ListSection title={t.sections.toast} footer={t.sections.toastFooter}>
      <ListRow className="justify-between">
        {t.toast.task}
        <span data-testid="toast-task-status" className="text-label-2">
          {done ? t.toast.done : t.toast.todo}
        </span>
      </ListRow>
      <ListRow className="flex-col items-stretch gap-2">
        <Button
          variant="secondary"
          onClick={() => {
            setDone(true);
            toast({ message: t.toast.validated, action: { onAction: () => setDone(false) } });
          }}
        >
          {t.toast.validate}
        </Button>
        <Button variant="plain" onClick={() => toast({ message: t.toast.plainMessage })}>
          {t.toast.plain}
        </Button>
      </ListRow>
    </ListSection>
  );
}

/** Ligne de choix du fuseau, proposée sur celui de l'appareil. */
export function TimeZoneSection() {
  const [zone, setZone] = useState(deviceTimeZone);
  return (
    <ListSection title={t.sections.timeZone} footer={t.sections.timeZoneFooter}>
      <TimeZonePicker value={zone} onValueChange={setZone} />
      <ListRow className="justify-between text-subhead">
        <span className="text-label-2">{t.timeZoneId}</span>
        <span data-testid="time-zone-value" className="font-mono text-label-2">
          {zone}
        </span>
      </ListRow>
    </ListSection>
  );
}

/** Dialogue de confirmation d'une action destructive. */
export function ConfirmSection() {
  const [open, setOpen] = useState(false);
  return (
    <ListSection title={t.sections.confirm}>
      <ListRow>
        <Button variant="destructive" className="flex-1" onClick={() => setOpen(true)}>
          {t.confirm.open}
        </Button>
      </ListRow>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t.confirm.title}
        description={t.confirm.description}
        confirmLabel={t.confirm.action}
        onConfirm={() => toast({ message: t.confirm.done })}
      />
    </ListSection>
  );
}

/** Les sélecteurs du formulaire de tâche : emoji, jours, intervalle, owner et poids. */
export function SelectorsSection() {
  const [emoji, setEmoji] = useState("🧺");
  const [weekdays, setWeekdays] = useState<readonly Weekday[]>([1, 3, 5]);
  const [interval, setInterval] = useState(7);
  const [owner, setOwner] = useState<string>(t.members[0]?.name ?? "");
  const [execution, setExecution] = useState<Weight>(2);
  const [thinking, setThinking] = useState<Weight>(3);
  const members = t.members.map((member, index) => ({
    id: member.name,
    name: member.name,
    tint: (index + 1) as MemberTint,
    emoji: member.emoji,
  }));

  return (
    <ListSection title={t.sections.selectors} footer={t.sections.selectorsFooter}>
      <ListRow className="flex-col items-start gap-3 py-4">
        <EmojiPicker value={emoji} onValueChange={setEmoji} />
      </ListRow>
      <ListRow className="flex-col items-start gap-3 py-4">
        <span className="text-subhead font-medium text-label">{fr.weekday.label}</span>
        <WeekdayPicker value={weekdays} onValueChange={setWeekdays} />
      </ListRow>
      <ListRow className="flex-col items-start gap-3 py-4">
        <span className="text-subhead font-medium text-label">{t.selectors.intervalLabel}</span>
        <Stepper
          label={t.selectors.intervalLabel}
          value={interval}
          onValueChange={setInterval}
          min={1}
          max={365}
          format={t.selectors.intervalUnit}
        />
      </ListRow>
      <ListRow className="flex-col items-start gap-3 py-4">
        <span className="text-subhead font-medium text-label">{t.selectors.ownerLabel}</span>
        <MemberPicker
          label={t.selectors.ownerLabel}
          members={members}
          value={owner}
          onValueChange={setOwner}
        />
      </ListRow>
      <ListRow className="flex-col items-stretch gap-4 py-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-subhead font-medium text-label">{fr.weights.execution}</span>
          <WeightPicker
            label={fr.weights.execution}
            value={execution}
            onValueChange={setExecution}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-subhead font-medium text-label">{fr.weights.thinking}</span>
          <WeightPicker label={fr.weights.thinking} value={thinking} onValueChange={setThinking} />
        </div>
      </ListRow>
    </ListSection>
  );
}
