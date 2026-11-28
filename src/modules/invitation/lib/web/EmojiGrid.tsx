import { useRef, type KeyboardEvent } from "react";
import { cn } from "../../../../web/lib/cn";

type EmojiGridProps = {
  emojis: readonly string[];
  value: string;
  onValueChange: (emoji: string) => void;
  /** Nom accessible du groupe. */
  label: string;
};

/**
 * Grille de choix d'un emoji (groupe radio) : un seul arrêt de tabulation, flèches pour parcourir,
 * Début et Fin pour les extrémités.
 */
export function EmojiGrid({ emojis, value, onValueChange, label }: EmojiGridProps) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function select(index: number) {
    const emoji = emojis[index];
    if (emoji === undefined) return;
    onValueChange(emoji);
    buttons.current[index]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent, index: number) {
    const last = emojis.length - 1;
    const targets: Record<string, number> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowDown: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      ArrowUp: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    const next = targets[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  }

  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-6 gap-2">
      {emojis.map((emoji, index) => {
        const checked = emoji === value;
        return (
          <button
            key={emoji}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={emoji}
            tabIndex={checked ? 0 : -1}
            onClick={() => onValueChange(emoji)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              "flex size-11 items-center justify-center rounded-full bg-surface-2 text-title-3 select-none active:opacity-70",
              checked && "ring-2 ring-accent ring-inset",
            )}
          >
            <span aria-hidden="true">{emoji}</span>
          </button>
        );
      })}
    </div>
  );
}
