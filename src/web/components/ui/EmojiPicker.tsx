import { ChevronDown, CircleAlert } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "../../lib/cn";
import { fr } from "../../lib/i18n/fr";
import { ICON_STROKE_WIDTH } from "./icon";

/** Colonnes de la grille d'emoji : les flèches haut/bas sautent d'autant de cases. */
const COLUMNS = 6;

type EmojiPickerProps = {
  value: string;
  onValueChange: (emoji: string) => void;
  label?: string;
  /** Message d'erreur sous le sélecteur (icône non emoji…). */
  error?: string;
  className?: string;
};

/**
 * Sélecteur d'emoji par catégories (DESIGN.md §2), ouvert en place dans le formulaire : cibles de
 * 44 px, catégories repliables, grille parcourable aux flèches (Début/Fin), choix annoncé par
 * `aria-pressed`. Le panneau prend toute la largeur disponible sous le déclencheur, sans rogner la
 * ligne icône + titre ; Échap ne ferme que le sélecteur et rend le focus au déclencheur.
 */
export function EmojiPicker({
  value,
  onValueChange,
  label = fr.emoji.label,
  error,
  className,
}: EmojiPickerProps) {
  const [open, setOpen] = useState(false);
  const [categoryIndex, setCategoryIndex] = useState(0);
  const gridId = useId();
  const errorId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const categories = fr.emoji.categories;
  const category = categories[categoryIndex] ?? categories[0];
  const emojis = category?.emojis ?? [];

  function closePanel() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function focusEmoji(index: number) {
    const clamped = Math.max(0, Math.min(emojis.length - 1, index));
    buttons.current[clamped]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent, index: number) {
    if (event.key === "Escape") {
      handlePanelKeyDown(event);
      return;
    }
    let next: number | undefined;
    if (event.key === "ArrowRight") next = index + 1;
    else if (event.key === "ArrowLeft") next = index - 1;
    else if (event.key === "ArrowDown") next = index + COLUMNS;
    else if (event.key === "ArrowUp") next = index - COLUMNS;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = emojis.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    focusEmoji(next);
  }

  function handlePanelKeyDown(event: KeyboardEvent<Element>) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    event.nativeEvent.stopImmediatePropagation();
    closePanel();
  }

  return (
    <>
      <div className={cn("flex shrink-0 flex-col gap-1.5", className)}>
        <span className="px-1 text-subhead font-medium text-label">{label}</span>
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={open}
          aria-controls={gridId}
          aria-label={fr.emoji.choose(value)}
          aria-describedby={error ? errorId : undefined}
          onClick={() => setOpen((current) => !current)}
          onKeyDown={open ? handlePanelKeyDown : undefined}
          className="inline-flex size-12 shrink-0 items-center justify-center gap-0.5 rounded-field bg-surface-2 text-title-3"
        >
          <span aria-hidden="true">{value}</span>
          <ChevronDown
            aria-hidden="true"
            strokeWidth={ICON_STROKE_WIDTH}
            className={cn(
              "size-4 text-label-2 transition-transform duration-(--dur-fast) motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </button>
        {error ? (
          <p
            id={errorId}
            className="flex max-w-40 items-start gap-1.5 px-1 text-footnote text-label"
          >
            <CircleAlert
              aria-hidden="true"
              className="mt-px size-4 shrink-0 text-late"
              strokeWidth={ICON_STROKE_WIDTH}
            />
            {error}
          </p>
        ) : null}
      </div>
      {open ? (
        <div
          id={gridId}
          className="order-last flex w-full min-w-0 basis-full flex-col gap-3 rounded-row bg-surface-2 p-3 shadow-1"
        >
          <div
            role="group"
            aria-label={fr.emoji.categoriesLabel}
            className="flex max-w-full gap-1.5 overflow-x-auto"
          >
            {categories.map((entry, index) => (
              <button
                key={entry.label}
                type="button"
                aria-pressed={index === categoryIndex}
                onKeyDown={handlePanelKeyDown}
                onClick={() => {
                  setCategoryIndex(index);
                  buttons.current = [];
                }}
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-footnote font-semibold",
                  index === categoryIndex
                    ? "bg-segment-pill text-label shadow-segment"
                    : "bg-surface text-label-2",
                )}
              >
                {entry.label}
              </button>
            ))}
          </div>
          <div role="group" aria-label={fr.emoji.gridLabel} className="grid grid-cols-6 gap-1">
            {emojis.map((emoji, index) => (
              <button
                key={`${category?.label ?? ""}-${emoji}`}
                ref={(element) => {
                  buttons.current[index] = element;
                }}
                type="button"
                aria-label={fr.profile.avatar.emoji(emoji)}
                aria-pressed={emoji === value}
                onClick={() => onValueChange(emoji)}
                onKeyDown={(event) => handleKeyDown(event, index)}
                className={cn(
                  "inline-flex size-11 items-center justify-center rounded-field text-title-3",
                  emoji === value ? "bg-accent-soft ring-2 ring-accent ring-inset" : "bg-surface",
                )}
              >
                <span aria-hidden="true">{emoji}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}
