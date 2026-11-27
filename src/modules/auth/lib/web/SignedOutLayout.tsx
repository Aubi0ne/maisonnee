import type { ReactNode } from "react";
import { fr } from "../../../../web/lib/i18n/fr";

type SignedOutLayoutProps = {
  title: string;
  /** Phrase d'accroche sous le titre. */
  intro?: string;
  children: ReactNode;
};

/** Page d'entrée sans session : sans barre d'onglets, marque, titre, puis le contenu de l'étape. */
export function SignedOutLayout({ title, intro, children }: SignedOutLayoutProps) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-8 bg-bg px-4 pt-[calc(env(safe-area-inset-top)+--spacing(12))] pb-[calc(env(safe-area-inset-bottom)+--spacing(8))] text-label min-[390px]:px-5">
      <header className="flex flex-col items-center gap-3 text-center">
        <div
          aria-hidden="true"
          className="flex size-19 items-center justify-center rounded-sheet bg-surface text-large-title shadow-1"
        >
          {fr.app.emoji}
        </div>
        <p className="text-subhead font-medium text-label-2">{fr.app.name}</p>
        <h1 className="text-large-title font-bold tracking-[-0.02em] text-label">{title}</h1>
        {intro ? <p className="max-w-80 text-body text-label-2">{intro}</p> : null}
      </header>
      {children}
    </main>
  );
}
