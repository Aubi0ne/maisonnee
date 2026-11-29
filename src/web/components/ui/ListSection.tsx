import { ChevronDown } from "lucide-react";
import { useId, type ReactNode } from "react";
import { cn } from "../../lib/cn";
import { ICON_STROKE_WIDTH } from "./icon";

type ListSectionProps = {
  /** En-tête Footnote en majuscules, au-dessus de l'encart. */
  title?: string;
  /** Pied optionnel sous l'encart. */
  footer?: ReactNode;
  /** Rendent l'en-tête repliable : bouton qui ouvre ou ferme l'encart. */
  onTitleClick?: (() => void) | undefined;
  /** État de l'encart repliable (défaut : ouvert). */
  expanded?: boolean | undefined;
  /** Lignes `ListRow`. */
  children: ReactNode;
  className?: string;
};

/** Liste groupée en encart (style iOS) : en-tête, lignes séparées par une hairline, pied. */
export function ListSection({
  title,
  footer,
  onTitleClick,
  expanded = true,
  children,
  className,
}: ListSectionProps) {
  const titleId = useId();
  const listId = useId();
  return (
    <section aria-labelledby={title ? titleId : undefined} className={className}>
      {title ? (
        <h2
          id={titleId}
          className="px-4 pb-2 text-footnote font-medium tracking-[0.02em] text-label-2 uppercase"
        >
          {onTitleClick ? (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={listId}
              onClick={onTitleClick}
              className="flex min-h-11 w-full items-center gap-1.5 text-left"
            >
              <span>{title}</span>
              <ChevronDown
                aria-hidden="true"
                strokeWidth={ICON_STROKE_WIDTH}
                className={cn(
                  "size-4 transition-transform duration-(--dur-fast) motion-reduce:transition-none",
                  expanded ? "rotate-0" : "-rotate-90",
                )}
              />
            </button>
          ) : (
            title
          )}
        </h2>
      ) : null}
      <ul
        id={listId}
        hidden={!expanded}
        className="overflow-hidden rounded-row bg-surface shadow-1"
      >
        {children}
      </ul>
      {footer ? <p className="px-4 pt-2 text-footnote text-label-2">{footer}</p> : null}
    </section>
  );
}

type ListRowProps = {
  children: ReactNode;
  className?: string;
};

/** Ligne d'une `ListSection` ; la hairline qui la sépare de la précédente part de la marge. */
export function ListRow({ children, className }: ListRowProps) {
  return (
    <li
      className={cn(
        "relative flex min-h-12 items-center gap-3 px-4 py-3 text-body text-label [li+&]:before:absolute [li+&]:before:top-0 [li+&]:before:right-0 [li+&]:before:left-4 [li+&]:before:h-(--hairline) [li+&]:before:bg-separator",
        className,
      )}
    >
      {children}
    </li>
  );
}
