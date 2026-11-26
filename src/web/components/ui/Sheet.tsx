import { Dialog } from "@base-ui/react/dialog";
import { AnimatePresence, useDragControls, type PanInfo } from "motion/react";
import * as m from "motion/react-m";
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { cn } from "../../lib/cn";
import { fr } from "../../lib/i18n/fr";
import { REDUCED_FADE, SPRING, useReducedMotionPreference } from "./motion";

/** Cran de la sheet : moyen (environ la moitié de l'écran) ou grand (presque plein écran). */
export type SheetDetent = "medium" | "large";

/** Glisser vers le bas au-delà de cette part de la hauteur ferme la sheet (ou la rabaisse). */
const DISMISS_RATIO = 0.3;
/** Au-delà de cette part, la sheet se ferme même depuis le grand cran. */
const FULL_DISMISS_RATIO = 0.6;
/** Vitesse (px/s) d'un lancer qui vaut un glisser complet. */
const FLICK_VELOCITY = 600;
/** Glisser vers le haut de plus de cette distance (px) passe au grand cran. */
const EXPAND_OFFSET = 48;

const heights: Record<SheetDetent, string> = {
  medium: "h-(--sheet-medium-height)",
  large: "h-(--sheet-large-height)",
};

type SheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Titre centré, nom accessible du dialogue. */
  title: string;
  /** Crans autorisés ; la sheet s'ouvre sur le premier. Défaut : grand seulement. */
  detents?: readonly SheetDetent[];
  /** Action « OK » en haut à droite : appelée, puis la sheet se ferme. Sans elle, « Annuler » seul. */
  confirm?: { label?: string; onConfirm: () => void; disabled?: boolean };
  /** Élément focalisé à l'ouverture (défaut : premier élément focalisable). */
  initialFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
};

/**
 * Bottom sheet modale (style iOS) : poignée, « Annuler » · titre · « OK » en haut, fond assombri,
 * entrée en ressort. Se ferme par « Annuler », Échap, un tap sur le fond ou en la glissant vers le
 * bas (30 % de sa hauteur ou un lancer) ; vers le haut, elle passe du cran moyen au grand.
 * Focus piégé dedans puis rendu à l'élément d'origine (Base UI Dialog).
 */
export function Sheet({ open, onOpenChange, ...panel }: SheetProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <AnimatePresence>
        {open ? <SheetPanel key="sheet" {...panel} onClose={() => onOpenChange(false)} /> : null}
      </AnimatePresence>
    </Dialog.Root>
  );
}

type SheetPanelProps = Omit<SheetProps, "open" | "onOpenChange"> & { onClose: () => void };

function SheetPanel({
  title,
  detents = ["large"],
  confirm,
  initialFocus,
  children,
  onClose,
}: SheetPanelProps) {
  const reduced = useReducedMotionPreference();
  const [detent, setDetent] = useState<SheetDetent>(detents[0] ?? "large");
  const dragControls = useDragControls();
  const popupRef = useRef<HTMLDivElement>(null);

  const hidden = reduced ? { opacity: 0 } : { y: "100%" };
  const shown = reduced ? { opacity: 1 } : { y: 0 };
  const transition = reduced ? REDUCED_FADE : SPRING;

  function handleDragEnd(_event: PointerEvent, { offset, velocity }: PanInfo) {
    const height = popupRef.current?.offsetHeight ?? window.innerHeight;
    if (offset.y > height * DISMISS_RATIO || velocity.y > FLICK_VELOCITY) {
      const lowerable = detent === "large" && detents.includes("medium");
      if (lowerable && offset.y < height * FULL_DISMISS_RATIO) setDetent("medium");
      else onClose();
    } else if (
      (offset.y < -EXPAND_OFFSET || velocity.y < -FLICK_VELOCITY) &&
      detent === "medium" &&
      detents.includes("large")
    ) {
      setDetent("large");
    }
  }

  return (
    <Dialog.Portal keepMounted>
      <Dialog.Backdrop
        className="fixed inset-0 z-40 bg-scrim"
        render={
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reduced ? REDUCED_FADE : { duration: 0.22, ease: "easeOut" }}
          />
        }
      />
      <Dialog.Popup
        ref={popupRef}
        initialFocus={initialFocus}
        data-detent={detent}
        className={cn(
          "fixed inset-x-0 bottom-0 z-40 flex flex-col overflow-hidden rounded-t-sheet bg-bg text-label shadow-sheet outline-none transition-[height] duration-(--dur-base) ease-(--ease-out) motion-reduce:transition-none",
          heights[detent],
        )}
        render={
          <m.div
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.06, bottom: 1 }}
            dragTransition={{ bounceStiffness: 420, bounceDamping: 36 }}
            onDragEnd={handleDragEnd}
            initial={hidden}
            animate={shown}
            exit={hidden}
            transition={transition}
          />
        }
      >
        {/* Zone de prise : poignée + barre d'actions ; le contenu, lui, défile librement. */}
        <div
          data-slot="sheet-grabber"
          onPointerDown={(event) => dragControls.start(event)}
          className="shrink-0 cursor-grab touch-none select-none active:cursor-grabbing"
        >
          <div aria-hidden="true" className="mx-auto mt-1.5 h-1.25 w-9 rounded-full bg-surface-3" />
          <div className="grid min-h-12 grid-cols-[1fr_auto_1fr] items-center gap-2 px-2">
            <Dialog.Close className="inline-flex h-11 items-center justify-self-start rounded-field px-2 text-body text-accent active:opacity-70">
              {fr.common.cancel}
            </Dialog.Close>
            <Dialog.Title className="max-w-[60vw] truncate text-headline font-semibold text-label">
              {title}
            </Dialog.Title>
            {confirm ? (
              <button
                type="button"
                disabled={confirm.disabled}
                onClick={() => {
                  confirm.onConfirm();
                  onClose();
                }}
                className="inline-flex h-11 items-center justify-self-end rounded-field px-2 text-body font-semibold text-accent active:opacity-70 disabled:opacity-40"
              >
                {confirm.label ?? fr.common.ok}
              </button>
            ) : null}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(env(safe-area-inset-bottom)+--spacing(6))] min-[390px]:px-5">
          {children}
        </div>
      </Dialog.Popup>
    </Dialog.Portal>
  );
}
