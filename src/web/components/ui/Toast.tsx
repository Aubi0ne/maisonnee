import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useState, useSyncExternalStore } from "react";
import { fr } from "../../lib/i18n/fr";
import { REDUCED_FADE, SPRING, useReducedMotionPreference } from "./motion";

/** Durée d'affichage d'un toast (DESIGN.md : toast « Annuler » 5 s). */
export const TOAST_DURATION_MS = 5000;

export type ToastOptions = {
  message: string;
  /** Action optionnelle, « Annuler » par défaut ; le toast se ferme après l'avoir lancée. */
  action?: { label?: string; onAction: () => void };
};

type ToastEntry = ToastOptions & { id: number };

let current: ToastEntry | null = null;
let lastId = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Affiche un toast en bas d'écran, au-dessus des onglets, pendant 5 s (`Toaster` doit être monté).
 * Un nouveau toast remplace le précédent. Rend un identifiant pour `dismissToast`.
 */
export function toast(options: ToastOptions): number {
  lastId += 1;
  current = { ...options, id: lastId };
  emit();
  return lastId;
}

/** Ferme le toast affiché (ou seulement celui d'identifiant `id` s'il est encore affiché). */
export function dismissToast(id?: number) {
  if (!current || (id !== undefined && current.id !== id)) return;
  current = null;
  emit();
}

/**
 * Zone des toasts (montée une fois par l'`AppShell`) : région `aria-live="polite"` toujours présente,
 * pour que chaque nouveau message soit annoncé sans voler le focus.
 */
export function Toaster() {
  const entry = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={fr.toast.region}
      data-slot="toaster"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tab-bar-height)+--spacing(2))] z-30 flex justify-center pr-[max(env(safe-area-inset-right),--spacing(4))] pl-[max(env(safe-area-inset-left),--spacing(4))]"
    >
      <AnimatePresence mode="wait">
        {entry ? <ToastCard key={entry.id} entry={entry} /> : null}
      </AnimatePresence>
    </div>
  );
}

function ToastCard({ entry }: { entry: ToastEntry }) {
  const reduced = useReducedMotionPreference();
  // Le compte à rebours s'arrête tant que le toast est survolé ou focalisé (temps réglable, WCAG 2.2.1).
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;

  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => dismissToast(entry.id), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [entry.id, paused]);

  const hidden = reduced ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 };
  const { action } = entry;

  return (
    <m.div
      data-slot="toast"
      initial={hidden}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
      transition={reduced ? REDUCED_FADE : SPRING}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      className="pointer-events-auto flex min-h-12 w-full max-w-md items-center gap-3 rounded-row bg-surface py-1 pr-1 pl-4 text-label shadow-sheet ring-(length:--hairline) ring-separator"
    >
      <p className="flex-1 py-2 text-subhead">{entry.message}</p>
      {action ? (
        <button
          type="button"
          onClick={() => {
            action.onAction();
            dismissToast(entry.id);
          }}
          className="inline-flex h-11 shrink-0 items-center rounded-field px-3 text-subhead font-semibold text-accent active:opacity-70"
        >
          {action.label ?? fr.common.undo}
        </button>
      ) : null}
    </m.div>
  );
}
