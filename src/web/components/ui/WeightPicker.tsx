import { useRef, type KeyboardEvent } from "react";
import { cn } from "../../lib/cn";
import { fr } from "../../lib/i18n/fr";

const LEVELS = [1, 2, 3] as const;

type Weight = (typeof LEVELS)[number];

type WeightPickerProps = {
  value: Weight;
  onValueChange: (value: Weight) => void;
  /** Nom accessible du poids (« Poids exécution », « Poids pensée »). */
  label: string;
  className?: string;
};

const NEXT_KEYS = new Set(["ArrowRight", "ArrowDown"]);
const PREVIOUS_KEYS = new Set(["ArrowLeft", "ArrowUp"]);

/**
 * Poids 1–3 en trois segments de 44 px. Le choix est un groupe radio : flèches (avec bouclage),
 * Début et Fin, un seul arrêt de tabulation, et « Niveau 2 sur 3 » comme nom accessible.
 */
export function WeightPicker({ value, onValueChange, label, className }: WeightPickerProps) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function select(index: number) {
    const level = LEVELS[index];
    if (!level) return;
    onValueChange(level);
    buttons.current[index]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent, index: number) {
    const last = LEVELS.length - 1;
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
      className={cn("grid grid-cols-3 gap-1 rounded-segment bg-surface-2 p-0.5", className)}
    >
      {LEVELS.map((level, index) => {
        const checked = value === level;
        return (
          <button
            key={level}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={fr.weights.level(level)}
            tabIndex={checked ? 0 : -1}
            onClick={() => onValueChange(level)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              "inline-flex h-11 items-center justify-center rounded-segment-pill text-subhead font-semibold",
              checked ? "bg-segment-pill text-label shadow-segment" : "text-label-2",
            )}
          >
            <span aria-hidden="true">{level}</span>
          </button>
        );
      })}
    </div>
  );
}
