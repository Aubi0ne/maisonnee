import type { ReactNode } from "react";

type EmptyStateProps = {
  emoji: string;
  /** Phrase calme, jamais culpabilisante. */
  title: string;
  description?: string;
  /** Action principale optionnelle (`Button`). */
  action?: ReactNode;
};

/** État vide d'un écran : illustration emoji, phrase calme, action principale optionnelle. */
export function EmptyState({ emoji, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex max-w-80 flex-col items-center text-center">
      <div
        aria-hidden="true"
        className="mb-5 flex size-19 items-center justify-center rounded-sheet bg-surface text-large-title shadow-1"
      >
        {emoji}
      </div>
      <h2 className="text-title-3 font-semibold text-label">{title}</h2>
      {description ? <p className="mt-2 text-subhead text-label-2">{description}</p> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
