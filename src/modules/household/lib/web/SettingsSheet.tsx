import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../../web/components/ui/Button";
import { ICON_STROKE_WIDTH } from "../../../../web/components/ui/icon";
import { ListRow, ListSection } from "../../../../web/components/ui/ListSection";
import { Sheet } from "../../../../web/components/ui/Sheet";
import { Skeleton } from "../../../../web/components/ui/Skeleton";
import { Stepper } from "../../../../web/components/ui/Stepper";
import { toast } from "../../../../web/components/ui/Toast";
import { cn } from "../../../../web/lib/cn";
import { fr } from "../../../../web/lib/i18n/fr";
import { useSettingsSheet } from "../../../../web/lib/settingsSheet";
import { meQuery } from "../../../auth/web";
import { VALIDATION_RULES, type Me, type QuietHours, type ValidationRule } from "../../index";
import { useUpdateHouseholdSettings } from "./queries";

const { settings: text } = fr.household;

type Draft = {
  readonly hours: QuietHours | undefined;
  readonly rule: ValidationRule | undefined;
  readonly setHours: (hours: QuietHours) => void;
  readonly setRule: (rule: ValidationRule) => void;
  readonly reset: () => void;
};

/** Brouillon des réglages : les valeurs du serveur tant que rien n'a été touché. */
function useDraft(household: Me["household"] | undefined): Draft {
  const [hours, setHours] = useState<QuietHours>();
  const [rule, setRule] = useState<ValidationRule>();
  return {
    hours: hours ?? household?.quietHours,
    rule: rule ?? household?.validationRule,
    setHours,
    setRule,
    reset: () => {
      setHours(undefined);
      setRule(undefined);
    },
  };
}

function isDirty(
  household: Me["household"] | undefined,
  hours: QuietHours | undefined,
  rule: ValidationRule | undefined,
): boolean {
  if (!household || !hours || !rule) return false;
  return (
    hours.startHour !== household.quietHours.startHour ||
    hours.endHour !== household.quietHours.endHour ||
    rule !== household.validationRule
  );
}

/**
 * Réglages du foyer (spec §4.4, §4.5, ADR 0021), sheet adressable par `?reglages` : un admin
 * règle les heures calmes et qui valide les propositions ; les autres membres les lisent. Les
 * changements sont directs (pas de proposition) ; la sheet ne se ferme qu'une fois le PATCH
 * accepté, pour qu'un échec réseau garde la saisie et propose de réessayer.
 */
export function SettingsSheet() {
  const { data } = useQuery(meQuery);
  const me = data ?? undefined;
  const update = useUpdateHouseholdSettings();
  const sheet = useSettingsSheet();
  const draft = useDraft(me?.household);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"invalid_quiet_hours" | "failed">();
  const editable = me?.member.role === "admin";
  const invalidHours = draft.hours !== undefined && draft.hours.startHour === draft.hours.endHour;
  const dirty = isDirty(me?.household, draft.hours, draft.rule);

  function close() {
    setError(undefined);
    draft.reset();
    sheet.close();
  }

  function changeHours(hours: QuietHours) {
    setError(undefined);
    draft.setHours(hours);
  }

  function changeRule(rule: ValidationRule) {
    setError(undefined);
    draft.setRule(rule);
  }

  async function save() {
    if (!draft.hours || !draft.rule) return;
    setBusy(true);
    setError(undefined);
    const outcome = await update({ quietHours: draft.hours, validationRule: draft.rule });
    setBusy(false);
    if (outcome.ok) {
      toast({ message: text.saved });
      close();
      return;
    }
    setError(outcome.reason);
  }

  return (
    <Sheet
      open={sheet.open}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={text.sheetTitle}
      closeLabel={fr.profile.close}
    >
      <SettingsBody
        me={me}
        draft={draft}
        editable={editable}
        onHoursChange={changeHours}
        onRuleChange={changeRule}
      />
      {editable ? (
        <SaveBar
          error={error}
          busy={busy}
          disabled={invalidHours || (!error && !dirty)}
          onSave={() => void save()}
        />
      ) : null}
    </Sheet>
  );
}

function SaveBar({
  error,
  busy,
  disabled,
  onSave,
}: {
  error: "invalid_quiet_hours" | "failed" | undefined;
  busy: boolean;
  disabled: boolean;
  onSave: () => void;
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-6 flex flex-col gap-2 border-t border-separator bg-bg px-4 pt-3 pb-1 min-[390px]:-mx-5 min-[390px]:px-5">
      {error ? (
        <p role="alert" className="text-center text-subhead text-label">
          {error === "invalid_quiet_hours" ? text.invalidHours : text.failed}
        </p>
      ) : null}
      <Button className="w-full" loading={busy} disabled={disabled} onClick={onSave}>
        {error ? text.retry : text.save}
      </Button>
    </div>
  );
}

function SettingsBody({
  me,
  draft,
  editable,
  onHoursChange,
  onRuleChange,
}: {
  me: Me | undefined;
  draft: Draft;
  editable: boolean;
  onHoursChange: (hours: QuietHours) => void;
  onRuleChange: (rule: ValidationRule) => void;
}) {
  if (!me || !draft.hours || !draft.rule) {
    return <Skeleton className="mt-2 h-48 w-full rounded-row" />;
  }
  return (
    <SettingsContent
      me={me}
      hours={draft.hours}
      rule={draft.rule}
      editable={editable}
      onHoursChange={onHoursChange}
      onRuleChange={onRuleChange}
    />
  );
}

function SettingsContent({
  me,
  hours,
  rule,
  editable,
  onHoursChange,
  onRuleChange,
}: {
  me: Me;
  hours: QuietHours;
  rule: ValidationRule;
  editable: boolean;
  onHoursChange: (hours: QuietHours) => void;
  onRuleChange: (rule: ValidationRule) => void;
}) {
  return (
    <div className="flex flex-col gap-6 pt-2">
      <QuietHoursSection
        quietHours={hours}
        timeZone={me.household.timeZone}
        editable={editable}
        onChange={onHoursChange}
      />
      <ValidationSection rule={rule} editable={editable} onChange={onRuleChange} />
      {editable ? null : <p className="text-center text-subhead text-label-2">{text.readOnly}</p>}
    </div>
  );
}

function QuietHoursSection({
  quietHours,
  timeZone,
  editable,
  onChange,
}: {
  quietHours: QuietHours;
  timeZone: string;
  editable: boolean;
  onChange: (quietHours: QuietHours) => void;
}) {
  const hours = text.quietHours;
  const set = (patch: Partial<QuietHours>) => onChange({ ...quietHours, ...patch });
  const invalid = quietHours.startHour === quietHours.endHour;

  return (
    <ListSection
      title={hours.title}
      footer={invalid ? <span role="alert">{text.invalidHours}</span> : hours.help(timeZone)}
    >
      {editable ? (
        <>
          <ListRow>
            <span className="flex-1">{hours.start}</span>
            <Stepper
              label={hours.start}
              value={quietHours.startHour}
              min={0}
              max={23}
              format={hours.hour}
              onValueChange={(startHour) => set({ startHour })}
            />
          </ListRow>
          <ListRow>
            <span className="flex-1">{hours.end}</span>
            <Stepper
              label={hours.end}
              value={quietHours.endHour}
              min={0}
              max={23}
              format={hours.hour}
              onValueChange={(endHour) => set({ endHour })}
            />
          </ListRow>
        </>
      ) : (
        <ListRow>
          <span className="flex-1">{hours.title}</span>
          <span className="text-label-2 tabular-nums">
            {text.summary(quietHours.startHour, quietHours.endHour)}
          </span>
        </ListRow>
      )}
    </ListSection>
  );
}

function ValidationSection({
  rule,
  editable,
  onChange,
}: {
  rule: ValidationRule;
  editable: boolean;
  onChange: (rule: ValidationRule) => void;
}) {
  const validation = text.validation;
  return (
    <ListSection title={validation.title} footer={validation.help}>
      <ListRow {...(editable ? { className: "p-0" } : {})}>
        {editable ? (
          <div
            role="radiogroup"
            aria-label={validation.title}
            className="flex w-full flex-col py-1"
          >
            {VALIDATION_RULES.map((value) => {
              const checked = value === rule;
              const option = validation.rules[value];
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={() => onChange(value)}
                  className="flex min-h-12 items-center gap-3 rounded-field px-4 py-2 text-left active:bg-surface-2"
                >
                  <span className="flex flex-1 flex-col">
                    <span className="font-medium">{option.label}</span>
                    <span className="text-footnote text-label-2">{option.description}</span>
                  </span>
                  <Check
                    aria-hidden="true"
                    strokeWidth={ICON_STROKE_WIDTH}
                    className={cn("size-5 text-accent", checked ? "opacity-100" : "opacity-0")}
                  />
                </button>
              );
            })}
          </div>
        ) : (
          <span className="flex flex-1 flex-col">
            <span className="font-medium">{validation.rules[rule].label}</span>
            <span className="text-footnote text-label-2">{validation.rules[rule].description}</span>
          </span>
        )}
      </ListRow>
    </ListSection>
  );
}
