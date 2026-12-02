import type { Weekday } from "../../../modules/tasks";
import { cn } from "../../lib/cn";
import { fr } from "../../lib/i18n/fr";

const WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7];

type WeekdayPickerProps = {
  value: readonly Weekday[];
  onValueChange: (value: readonly Weekday[]) => void;
  label?: string;
  className?: string;
};

/**
 * Sélection multi-jours (L M M J V S D) : sept pastilles de 44 px, `aria-pressed` et nom complet du
 * jour lu par les technologies d'assistance. Un jour déjà choisi se retire d'un tap.
 */
export function WeekdayPicker({
  value,
  onValueChange,
  label = fr.weekday.label,
  className,
}: WeekdayPickerProps) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-1.5", className)}>
      {WEEKDAYS.map((day) => {
        const checked = value.includes(day);
        const name = fr.weekday.names[day - 1] ?? String(day);
        return (
          <button
            key={day}
            type="button"
            aria-label={name}
            aria-pressed={checked}
            onClick={() =>
              onValueChange(
                checked
                  ? value.filter((entry) => entry !== day)
                  : [...value, day].toSorted((a, b) => a - b),
              )
            }
            className={cn(
              "inline-flex size-11 items-center justify-center rounded-full text-subhead font-semibold select-none",
              checked ? "bg-accent text-on-accent" : "bg-surface-2 text-label active:bg-surface-3",
            )}
          >
            {fr.weekday.short[day - 1] ?? String(day)}
          </button>
        );
      })}
    </div>
  );
}
