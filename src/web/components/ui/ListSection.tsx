import { useId, type ReactNode } from "react";
import { cn } from "../../lib/cn";

type ListSectionProps = {
  /** En-tête Footnote en majuscules, au-dessus de l'encart. */
  title?: string;
  /** Pied optionnel sous l'encart. */
  footer?: ReactNode;
  /** Lignes `ListRow`. */
  children: ReactNode;
  className?: string;
};

/** Liste groupée en encart (style iOS) : en-tête, lignes séparées par une hairline, pied. */
export function ListSection({ title, footer, children, className }: ListSectionProps) {
  const titleId = useId();
  return (
    <section aria-labelledby={title ? titleId : undefined} className={className}>
      {title ? (
        <h2
          id={titleId}
          className="px-4 pb-2 text-footnote font-medium tracking-[0.02em] text-label-2 uppercase"
        >
          {title}
        </h2>
      ) : null}
      <ul className="overflow-hidden rounded-row bg-surface shadow-1">{children}</ul>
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
