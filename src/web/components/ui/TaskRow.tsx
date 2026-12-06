import { Check } from "lucide-react";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "../../lib/cn";
import { Avatar, type MemberTint } from "./Avatar";
import { Badge } from "./Badge";
import { ICON_STROKE_WIDTH } from "./icon";
import { StepRing } from "./StepRing";
import { useReducedMotionPreference } from "./motion";

/** Distance (px) d'un glissement qui vaut une validation. */
const SWIPE_THRESHOLD = 64;
/** Course maximale du geste, pour garder la ligne lisible. */
const SWIPE_MAX = 96;
/** Seuil (px) au-delà duquel un glissement abandonné ne doit plus compter comme un tap. */
const SWIPE_DEADZONE = 12;
/** Un geste plus vertical que cela est un défilement, pas un swipe. */
const SWIPE_MAX_SLOPE = 40;

const circleClass = (done: boolean, overdue: boolean): string =>
  done ? "border-done bg-done text-on-accent" : overdue ? "border-late" : "border-label-2";

const titleClass = (done: boolean): string =>
  done ? "font-medium text-label-2 line-through decoration-label-3" : "font-semibold text-label";

const reasonClass = (done: boolean, overdue: boolean): string =>
  overdue && !done ? "text-late" : "text-label-2";

const isSwipeTrigger = (dx: number, dy: number): boolean =>
  dx >= SWIPE_THRESHOLD && Math.abs(dy) < SWIPE_MAX_SLOPE;

function DoneCheck({ done }: { done: boolean }) {
  return done ? <Check className="size-4" strokeWidth={ICON_STROKE_WIDTH} /> : null;
}

export type TaskRowProps = {
  emoji: string;
  title: string;
  /** Raison lisible (« Prévue lundi », « Faite à 13:20 »…). */
  reason: string;
  trigger: "auto" | "manual";
  /** Owner de la tâche, affiché en mode Foyer à côté du badge. */
  owner?:
    | {
        readonly name: string;
        readonly tint: MemberTint;
        readonly emoji?: string | undefined;
      }
    | undefined;
  /** Routine séquentielle : l'anneau remplace la case ronde (k/n). */
  stepRing?: { readonly done: number; readonly total: number; readonly late: boolean } | undefined;
  /** Validation déjà faite aujourd'hui : la ligne se tape pour annuler. */
  done?: boolean | undefined;
  /** Due depuis un jour antérieur : mise en évidence discrète, jamais culpabilisante. */
  overdue?: boolean | undefined;
  /** Nom accessible du geste principal (valider, valider pour demain, annuler). */
  actionLabel?: string | undefined;
  /** Geste principal (case ronde et swipe). Sans lui, la ligne n'ouvre que la fiche. */
  onAction?: (() => void) | undefined;
  /** Nom accessible de l'ouverture de la fiche (« Ouvrir Lessive »). */
  openLabel?: string | undefined;
  /** Ouvre la fiche de la tâche : tap sur le corps de la ligne. */
  onOpen?: (() => void) | undefined;
};

function RowBody({
  emoji,
  title,
  reason,
  trigger,
  owner,
  done,
  overdue,
}: Pick<TaskRowProps, "emoji" | "title" | "reason" | "trigger" | "owner"> & {
  done: boolean;
  overdue: boolean;
}) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex items-start gap-2">
          <span aria-hidden="true" className="text-headline">
            {emoji}
          </span>
          <span className={cn("min-w-0 flex-1 text-headline break-words", titleClass(done))}>
            {title}
          </span>
        </span>
        <span
          className={cn(
            "mt-0.5 block text-subhead break-words tabular-nums",
            reasonClass(done, overdue),
          )}
        >
          {reason}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {owner ? (
          <Avatar name={owner.name} tint={owner.tint} emoji={owner.emoji} size={24} />
        ) : null}
        <Badge kind={trigger} />
      </span>
    </>
  );
}

function Circle({
  done,
  overdue,
  stepRing,
}: {
  done: boolean;
  overdue: boolean;
  stepRing?: TaskRowProps["stepRing"];
}) {
  if (stepRing) {
    return <StepRing done={stepRing.done} total={stepRing.total} late={stepRing.late} />;
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full border-2",
        circleClass(done, overdue),
      )}
    >
      <DoneCheck done={done} />
    </span>
  );
}

const ROW_CLASS =
  "relative flex min-h-15 w-full touch-pan-y items-center gap-3 bg-surface px-4 py-3 text-left";

/** Ligne scindée : case ronde (44 px) à gauche, corps qui ouvre la fiche. */
const SPLIT_ROW_CLASS =
  "relative flex min-h-15 w-full touch-pan-y items-center bg-surface pr-4 pl-1.5 text-left";

const ITEM_CLASS =
  "relative overflow-hidden [li+&]:before:absolute [li+&]:before:top-0 [li+&]:before:right-0 [li+&]:before:left-14 [li+&]:before:z-10 [li+&]:before:h-(--hairline) [li+&]:before:bg-separator";

/**
 * Ligne de tâche (DESIGN.md) : case ronde, emoji, titre, raison, pastille 🤖/🧠.
 * - Avec `onAction` seul : un tap sur la ligne (cible ≥ 44 px) ou un swipe vers la droite valide ;
 *   une ligne faite aujourd'hui se tape pour annuler.
 * - Avec `onAction` et `onOpen` : la case ronde (44 px) et le swipe valident, le corps ouvre la fiche.
 * - Avec `onOpen` seul : la ligne entière ouvre la fiche (onglet Tâches), sans case ni swipe.
 * Le geste a toujours l'équivalent bouton, et le glissement visuel est désactivé quand les
 * mouvements sont réduits.
 */
/** Bouton transparent posé sur toute la zone : son nom accessible ne contient aucun texte visible,
 * donc le texte de la ligne reste lisible et `aria-label` garde un libellé court (SC 2.5.3). */
const OVERLAY_BUTTON_CLASS = "absolute inset-0 focus-visible:-outline-offset-2";

export function TaskRow(props: TaskRowProps) {
  const { onAction, onOpen, openLabel, done = false, overdue = false } = props;
  if (!onAction) {
    return (
      <li className={ITEM_CLASS}>
        <div className={ROW_CLASS}>
          <button
            type="button"
            aria-label={openLabel}
            onClick={onOpen}
            className={OVERLAY_BUTTON_CLASS}
          />
          <RowBody {...props} done={done} overdue={overdue} />
        </div>
      </li>
    );
  }
  return <SwipeRow {...props} onAction={onAction} done={done} overdue={overdue} />;
}

function SwipeRow({
  emoji,
  title,
  reason,
  trigger,
  owner,
  done,
  overdue,
  actionLabel,
  onAction,
  openLabel,
  onOpen,
  stepRing,
}: TaskRowProps & { onAction: () => void; done: boolean; overdue: boolean }) {
  const reduced = useReducedMotionPreference();
  const [drag, setDrag] = useState(0);
  const origin = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const swiped = useRef(false);

  const endGesture = (event: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const start = origin.current;
    const moved = drag;
    origin.current = null;
    setDrag(0);
    if (!start || start.pointerId !== event.pointerId || cancelled || done) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (isSwipeTrigger(dx, dy)) {
      swiped.current = true;
      onAction();
      return;
    }
    if (Math.abs(dx) > SWIPE_DEADZONE || moved > SWIPE_DEADZONE) {
      swiped.current = true;
    }
  };

  /** Un clic qui suit un glissement n'est pas un tap (sauf clavier : `detail` vaut 0). */
  const tap = (handler: (() => void) | undefined) => (event: { detail: number }) => {
    if (swiped.current && event.detail > 0) {
      swiped.current = false;
      return;
    }
    swiped.current = false;
    handler?.();
  };

  const gesture = {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      swiped.current = false;
      if (done || (event.pointerType === "mouse" && event.button !== 0)) return;
      origin.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      const start = origin.current;
      if (!start || start.pointerId !== event.pointerId || done) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (drag === 0 && Math.abs(dy) > Math.abs(dx)) return;
      // Capturer seulement une fois le glissement engagé : un simple tap garde sa cible (case ou
      // corps de la ligne), sinon le clic serait redirigé vers le conteneur.
      if (
        Math.abs(dx) > SWIPE_DEADZONE &&
        !event.currentTarget.hasPointerCapture(event.pointerId)
      ) {
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      setDrag(reduced ? 0 : Math.max(0, Math.min(dx, SWIPE_MAX)));
    },
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => endGesture(event, false),
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => endGesture(event, true),
    style: drag > 0 ? { transform: `translateX(${drag}px)` } : undefined,
  };
  const slide =
    drag === 0 && "transition-transform duration-(--dur-fast) motion-reduce:transition-none";
  const body = { emoji, title, reason, trigger, owner, done, overdue };

  return (
    <li className={ITEM_CLASS}>
      {drag > 0 ? (
        <span
          aria-hidden="true"
          className="absolute inset-0 flex items-center bg-done-soft pl-5 text-done"
        >
          <Check className="size-5" strokeWidth={ICON_STROKE_WIDTH} />
        </span>
      ) : null}
      {onOpen ? (
        <div {...gesture} className={cn(SPLIT_ROW_CLASS, slide)}>
          <span className="relative flex size-11 shrink-0 items-center justify-center">
            <button
              type="button"
              aria-label={actionLabel}
              onClick={tap(onAction)}
              className="absolute inset-0 rounded-full focus-visible:-outline-offset-2"
            />
            <Circle done={done} overdue={overdue} stepRing={stepRing} />
          </span>
          <div className="relative flex min-h-15 min-w-0 flex-1 items-center gap-3 py-3 pl-1.5 text-left">
            <button
              type="button"
              aria-label={openLabel}
              onClick={tap(onOpen)}
              className={OVERLAY_BUTTON_CLASS}
            />
            <RowBody {...body} />
          </div>
        </div>
      ) : (
        <div {...gesture} className={cn(ROW_CLASS, slide)}>
          <button
            type="button"
            aria-label={actionLabel}
            onClick={tap(onAction)}
            className={OVERLAY_BUTTON_CLASS}
          />
          <Circle done={done} overdue={overdue} stepRing={stepRing} />
          <RowBody {...body} />
        </div>
      )}
    </li>
  );
}
