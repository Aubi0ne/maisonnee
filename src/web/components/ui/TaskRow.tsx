import { Check } from "lucide-react";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "../../lib/cn";
import { Badge } from "./Badge";
import { ICON_STROKE_WIDTH } from "./icon";
import { useReducedMotionPreference } from "./motion";

/** Distance (px) d'un glissement qui vaut une validation. */
const SWIPE_THRESHOLD = 64;
/** Course maximale du geste, pour garder la ligne lisible. */
const SWIPE_MAX = 96;
/** Un geste plus vertical que cela est un défilement, pas un swipe. */
const SWIPE_MAX_SLOPE = 40;

const circleClass = (done: boolean, overdue: boolean): string =>
  done ? "border-done bg-done text-on-accent" : overdue ? "border-late" : "border-separator";

const titleClass = (done: boolean): string => (done ? "text-label-2" : "text-label");

const reasonClass = (done: boolean, overdue: boolean): string =>
  overdue && !done ? "text-late" : "text-label-2";

function DoneCheck({ done }: { done: boolean }) {
  return done ? <Check className="size-4" strokeWidth={ICON_STROKE_WIDTH} /> : null;
}

export type TaskRowProps = {
  emoji: string;
  title: string;
  /** Raison lisible (« Prévue lundi », « Faite à 13:20 »…). */
  reason: string;
  trigger: "auto" | "manual";
  /** Validation déjà faite aujourd'hui : la ligne se tape pour annuler. */
  done?: boolean;
  /** Due depuis un jour antérieur : mise en évidence discrète, jamais culpabilisante. */
  overdue?: boolean;
  /** Nom accessible du bouton (valider, valider pour demain, annuler). */
  actionLabel: string;
  onAction: () => void;
};

/**
 * Ligne de tâche d'Aujourd'hui (DESIGN.md) : case ronde, emoji, titre, raison, pastille 🤖/🧠.
 * Un tap sur la ligne (cible ≥ 44 px) ou un swipe vers la droite valide ; une ligne faite aujourd'hui
 * se tape pour annuler. Le geste a toujours l'équivalent bouton, et le swipe est désactivé quand
 * les mouvements sont réduits.
 */
export function TaskRow({
  emoji,
  title,
  reason,
  trigger,
  done = false,
  overdue = false,
  actionLabel,
  onAction,
}: TaskRowProps) {
  const reduced = useReducedMotionPreference();
  const [drag, setDrag] = useState(0);
  const origin = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const swiped = useRef(false);

  const endGesture = (event: ReactPointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const start = origin.current;
    origin.current = null;
    setDrag(0);
    if (!start || start.pointerId !== event.pointerId || cancelled || done) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (dx < SWIPE_THRESHOLD || Math.abs(dy) >= SWIPE_MAX_SLOPE) return;
    swiped.current = true;
    onAction();
  };

  return (
    <li className="relative overflow-hidden [li+&]:before:absolute [li+&]:before:top-0 [li+&]:before:right-0 [li+&]:before:left-4 [li+&]:before:z-10 [li+&]:before:h-(--hairline) [li+&]:before:bg-separator">
      <span
        aria-hidden="true"
        className="absolute inset-0 flex items-center bg-done-soft pl-5 text-done"
      >
        <Check className="size-5" strokeWidth={ICON_STROKE_WIDTH} />
      </span>
      <button
        type="button"
        aria-label={actionLabel}
        onClick={() => {
          if (swiped.current) {
            swiped.current = false;
            return;
          }
          onAction();
        }}
        onPointerDown={(event) => {
          if (done || (event.pointerType === "mouse" && event.button !== 0)) return;
          origin.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const start = origin.current;
          if (!start || start.pointerId !== event.pointerId || done) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (drag === 0 && Math.abs(dy) > Math.abs(dx)) return;
          setDrag(reduced ? 0 : Math.max(0, Math.min(dx, SWIPE_MAX)));
        }}
        onPointerUp={(event) => endGesture(event, false)}
        onPointerCancel={(event) => endGesture(event, true)}
        style={drag > 0 ? { transform: `translateX(${drag}px)` } : undefined}
        className={cn(
          "relative flex min-h-15 w-full touch-pan-y items-center gap-3 bg-surface px-4 py-3 text-left",
          drag === 0 && "transition-transform duration-(--dur-fast) motion-reduce:transition-none",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-full border-2",
            circleClass(done, overdue),
          )}
        >
          <DoneCheck done={done} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start gap-2">
            <span aria-hidden="true" className="text-headline">
              {emoji}
            </span>
            <span
              className={cn(
                "min-w-0 flex-1 text-headline font-semibold break-words",
                titleClass(done),
              )}
            >
              {title}
            </span>
          </span>
          <span className={cn("mt-0.5 block text-subhead break-words", reasonClass(done, overdue))}>
            {reason}
          </span>
        </span>
        <Badge kind={trigger} />
      </button>
    </li>
  );
}
