import { Minus, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { fr } from "../../lib/i18n/fr";
import { ICON_STROKE_WIDTH } from "./icon";

type StepperProps = {
  value: number;
  onValueChange: (value: number) => void;
  min: number;
  max: number;
  /** Nom accessible du réglage (« Intervalle », « Délai max »…). */
  label: string;
  /** Rendu de la valeur (« 7 j ») ; par défaut le nombre. */
  format?: (value: number) => ReactNode;
  className?: string;
};

/**
 * Incrément/décrément borné : deux boutons de 44 px, désactivés aux bornes, et une valeur annoncée
 * poliment. Le libellé des boutons porte le nom du réglage, pour rester compréhensible hors contexte.
 */
export function Stepper({
  value,
  onValueChange,
  min,
  max,
  label,
  format,
  className,
}: StepperProps) {
  const clamp = (next: number) => Math.min(max, Math.max(min, next));
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("inline-flex items-center gap-1 rounded-field bg-surface-2 p-1", className)}
    >
      <button
        type="button"
        aria-label={fr.stepper.decrease(label)}
        disabled={value <= min}
        onClick={() => onValueChange(clamp(value - 1))}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-field text-accent active:bg-surface-3 disabled:text-label-3 disabled:active:bg-transparent"
      >
        <Minus aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE_WIDTH} />
      </button>
      <output
        aria-live="polite"
        className="min-w-10 px-1 text-center text-body font-semibold text-label tabular-nums"
      >
        {format ? format(value) : value}
      </output>
      <button
        type="button"
        aria-label={fr.stepper.increase(label)}
        disabled={value >= max}
        onClick={() => onValueChange(clamp(value + 1))}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-field text-accent active:bg-surface-3 disabled:text-label-3 disabled:active:bg-transparent"
      >
        <Plus aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE_WIDTH} />
      </button>
    </div>
  );
}
