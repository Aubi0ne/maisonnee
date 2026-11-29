import { useEffect, useRef, useState, type ReactNode } from "react";

type LargeTitleProps = {
  title: string;
  /** Sous-titre sous le grand titre (ex. « Mardi 24 novembre »). */
  subtitle?: string;
  /** Actions alignées à droite du grand titre (avatar profil, `+`…). */
  actions?: ReactNode;
};

/**
 * Grand titre d'onglet (34/41) avec ses actions à droite. Quand il passe sous la barre du haut au
 * scroll, un en-tête compact sticky (titre centré 17/22, fond flou) prend le relais ; il disparaît
 * au retour en haut.
 *
 * À placer en premier enfant direct de l'écran : l'en-tête compact est sticky sur toute sa hauteur.
 */
export function LargeTitle({ title, subtitle, actions }: LargeTitleProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    const bar = barRef.current;
    const heading = titleRef.current;
    if (!bar || !heading) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      setCompact(heading.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom);
    };
    const onScroll = () => {
      if (frame === 0) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <>
      {/* Doublon visuel du h1 : masqué des technologies d'assistance. */}
      <div
        ref={barRef}
        aria-hidden="true"
        data-slot="large-title-bar"
        data-compact={compact}
        className="group pointer-events-none sticky top-0 z-10 -mb-(--nav-bar-height) h-(--nav-bar-height) pt-[env(safe-area-inset-top)]"
      >
        <div className="material-bar absolute inset-0 border-b-(length:--hairline) border-separator opacity-0 transition-opacity duration-(--dur-base) ease-(--ease-out) group-data-[compact=true]:opacity-100 motion-reduce:duration-(--dur-fast)" />
        <p className="invisible relative flex h-full items-center justify-center truncate px-16 text-headline font-semibold text-label opacity-0 transition-[opacity,visibility] duration-(--dur-base) ease-(--ease-out) group-data-[compact=true]:visible group-data-[compact=true]:opacity-100 motion-reduce:duration-(--dur-fast)">
          {title}
        </p>
      </div>
      <header className="flex items-end justify-between gap-3 px-4 pt-[calc(env(safe-area-inset-top)+--spacing(3))] pb-4 min-[390px]:px-5">
        <div className="min-w-0">
          <h1
            ref={titleRef}
            className="min-w-0 text-large-title font-bold tracking-[-0.02em] break-words text-label"
          >
            {title}
          </h1>
          {subtitle ? <p className="mt-0.5 text-subhead text-label-2">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2 pb-1">{actions}</div> : null}
      </header>
    </>
  );
}
