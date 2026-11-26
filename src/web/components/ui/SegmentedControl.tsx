import * as m from "motion/react-m";
import { useId, useRef, type KeyboardEvent } from "react";
import { cn } from "../../lib/cn";
import { SPRING } from "./motion";

export type SegmentedOption<T extends string> = { value: T; label: string };

type SegmentedControlProps<T extends string> = {
  options: readonly SegmentedOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  /** Nom accessible du groupe (ex. « Portée »). */
  label: string;
  className?: string;
};

const NEXT_KEYS = new Set(["ArrowRight", "ArrowDown"]);
const PREVIOUS_KEYS = new Set(["ArrowLeft", "ArrowUp"]);

/**
 * Choix exclusif entre 2 à 4 segments (Moi / Foyer ; Mois / Semaine / Jour) : pastille animée qui
 * glisse vers le segment choisi (`layoutId`). Sémantique de groupe radio : un seul arrêt de
 * tabulation, flèches (avec bouclage), Début et Fin pour changer de segment.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  label,
  className,
}: SegmentedControlProps<T>) {
  const pillId = useId();
  const segments = useRef<(HTMLButtonElement | null)[]>([]);

  function select(index: number) {
    const option = options[index];
    if (!option) return;
    onValueChange(option.value);
    segments.current[index]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent, index: number) {
    const last = options.length - 1;
    let next: number | undefined;
    if (NEXT_KEYS.has(event.key)) next = index === last ? 0 : index + 1;
    else if (PREVIOUS_KEYS.has(event.key)) next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "grid auto-cols-fr grid-flow-col rounded-[9px] bg-surface-2 p-0.5 select-none",
        className,
      )}
    >
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            ref={(element) => {
              segments.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onValueChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            // Pastille de 32 px, cible tactile étendue à 44 px par le pseudo-élément.
            className="relative h-8 rounded-[7px] text-subhead font-medium text-label after:absolute after:inset-x-0 after:-inset-y-1.5 aria-checked:font-semibold"
          >
            {checked ? (
              <m.span
                layoutId={pillId}
                transition={SPRING}
                aria-hidden="true"
                className="absolute inset-0 rounded-[7px] bg-surface shadow-[0_2px_6px_oklch(0%_0_0/0.1),0_0_0_0.5px_oklch(0%_0_0/0.04)] dark:bg-surface-3"
              />
            ) : null}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
