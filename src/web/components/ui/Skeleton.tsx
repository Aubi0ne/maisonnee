import { fr } from "../../lib/i18n/fr";
import { cn } from "../../lib/cn";

/** Bloc de squelette (forme libre) ; le reflet s'arrête si mouvement réduit. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("skeleton-shimmer bg-surface-2", className)} />;
}

/**
 * Squelette d'une liste groupée, aux formes des vraies lignes (case, titre, raison) :
 * remplace toujours un spinner plein écran.
 */
export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label={fr.common.loading} className="rounded-row bg-surface shadow-1">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="relative flex min-h-15 items-center gap-3 px-4 py-3 [&+&]:before:absolute [&+&]:before:top-0 [&+&]:before:right-0 [&+&]:before:left-13 [&+&]:before:h-(--hairline) [&+&]:before:bg-separator"
        >
          <Skeleton className="size-6.5 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className={cn("h-4 rounded-full", i % 2 === 0 ? "w-2/3" : "w-1/2")} />
            <Skeleton className={cn("h-3 rounded-full", i % 2 === 0 ? "w-2/5" : "w-3/5")} />
          </div>
        </div>
      ))}
    </div>
  );
}
