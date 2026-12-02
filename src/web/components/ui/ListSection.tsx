import { ChevronDown } from "lucide-react";
import { useId, type ReactNode } from "react";
import { cn } from "../../lib/cn";
import { ICON_STROKE_WIDTH } from "./icon";

type ListSectionProps = {
  /** En-tête Footnote en majuscules, au-dessus de l'encart. */
  title?: string;
  /** « late » teinte le titre en corail calme (`--late`), jamais en rouge vif. */
  tone?: "default" | "late" | undefined;
  /** Compteur discret affiché à droite du titre (chiffres tabulaires). */
  count?: number | undefined;
  /** Élément décoratif avant le titre (avatar d'un membre). */
  leading?: ReactNode;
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

type SectionHeadingProps = {
  titleId: string;
  listId: string;
  title: string;
  tone: "default" | "late";
  count: number | undefined;
  leading: ReactNode;
  onTitleClick: (() => void) | undefined;
  expanded: boolean;
};

function SectionHeading({
  titleId,
  listId,
  title,
  tone,
  count,
  leading,
  onTitleClick,
  expanded,
}: SectionHeadingProps) {
  const toneClass = tone === "late" ? "text-late" : "text-label-2";
  if (onTitleClick) {
    return (
      <h2 id={titleId} className={cn("px-4", toneClass)}>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-label={title}
          onClick={onTitleClick}
          className="-mt-4.5 flex min-h-11 w-full items-center gap-1.5 pt-4.5 pb-2 text-left text-footnote font-medium tracking-[0.02em] uppercase"
        >
          <span>{title}</span>
          <ChevronDown
            aria-hidden="true"
            strokeWidth={ICON_STROKE_WIDTH}
            className={cn(
              "size-4 shrink-0 transition-transform duration-(--dur-fast) motion-reduce:transition-none",
              expanded ? "rotate-0" : "-rotate-90",
            )}
          />
          {count !== undefined ? (
            <span aria-hidden="true" className="ml-auto text-label-2 tabular-nums">
              {count}
            </span>
          ) : null}
        </button>
      </h2>
    );
  }
  return (
    <h2
      id={titleId}
      className={cn(
        "flex items-center justify-between gap-2 px-4 pb-2 text-footnote font-medium tracking-[0.02em] uppercase",
        toneClass,
      )}
    >
      <span className="flex items-center gap-2">
        {leading ? <span aria-hidden="true">{leading}</span> : null}
        <span>{title}</span>
      </span>
      {count !== undefined ? (
        <span aria-hidden="true" className="text-label-2 tabular-nums">
          {count}
        </span>
      ) : null}
    </h2>
  );
}

/** Liste groupée en encart (style iOS) : en-tête, lignes séparées par une hairline, pied. */
export function ListSection({
  title,
  tone = "default",
  count,
  leading,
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
        <SectionHeading
          titleId={titleId}
          listId={listId}
          title={title}
          tone={tone}
          count={count}
          leading={leading}
          onTitleClick={onTitleClick}
          expanded={expanded}
        />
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
