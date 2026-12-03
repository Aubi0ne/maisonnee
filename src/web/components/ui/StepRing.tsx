import { cn } from "../../lib/cn";
import { fr } from "../../lib/i18n/fr";

export type StepRingSize = 28 | 44;

export type StepRingProps = {
  readonly done: number;
  readonly total: number;
  /** L'étape en cours est en retard : son segment prend l'accent « late ». */
  readonly late?: boolean | undefined;
  readonly size?: StepRingSize;
  /** Nom accessible ; par défaut « 1 étape sur 3 ». */
  readonly label?: string | undefined;
};

const colorOf = (index: number, done: number, late: boolean): string => {
  if (index < done) return "var(--done)";
  return index === done && late ? "var(--late)" : "var(--surface-3)";
};

const textOf = (size: StepRingSize) =>
  size === 28 ? { fontSize: 10, offset: 3.5 } : { fontSize: 13, offset: 5 };

/**
 * Anneau de progression d'une routine séquentielle (DESIGN.md) : un segment par étape, rempli
 * jusqu'à `done`, avec le compteur `k/n` au centre. Purement décoratif en soi : le geste vit sur le
 * bouton 44 px qui l'entoure (TaskRow, fiche tâche).
 */
export function StepRing({ done, total, late = false, size = 28, label }: StepRingProps) {
  const safeTotal = Math.max(0, total);
  const safeDone = Math.min(Math.max(0, done), safeTotal);
  const center = size / 2;
  const radius = size === 44 ? 18 : 11;
  const stroke = size === 44 ? 5 : 3;
  const circumference = 2 * Math.PI * radius;
  const segment = safeTotal === 0 ? 0 : circumference / safeTotal;
  const gap = safeTotal > 1 ? 1.5 : 0;
  const text = textOf(size);
  return (
    <span
      role="img"
      aria-label={label ?? fr.stepRing.label(safeDone, safeTotal)}
      className={cn(
        "inline-flex shrink-0 items-center justify-center",
        size === 44 ? "size-11" : "size-7",
      )}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="size-full" aria-hidden="true">
        {safeTotal === 0 ? (
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="var(--surface-3)"
            strokeWidth={stroke}
          />
        ) : (
          Array.from({ length: safeTotal }, (_, index) => (
            <circle
              key={index}
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={colorOf(index, safeDone, late)}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${Math.max(segment - gap, 0.5)} ${circumference}`}
              strokeDashoffset={-index * segment}
              transform={`rotate(-90 ${center} ${center})`}
            />
          ))
        )}
        <text
          x={center}
          y={center + text.offset}
          textAnchor="middle"
          fontSize={text.fontSize}
          fontWeight="700"
          fill="var(--label-2)"
        >
          {`${safeDone}/${safeTotal}`}
        </text>
      </svg>
    </span>
  );
}
