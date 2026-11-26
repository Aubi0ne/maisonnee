import { AlertDialog } from "@base-ui/react/alert-dialog";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useRef } from "react";
import { fr } from "../../lib/i18n/fr";
import { Button } from "./Button";
import { REDUCED_FADE, SPRING, useReducedMotionPreference } from "./motion";

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Question posée (ex. « Retirer Sam du foyer ? »). */
  title: string;
  /** Conséquences concrètes, en une ou deux phrases. */
  description?: string;
  /** Libellé explicite de l'action destructive (« Retirer Sam du foyer »), jamais « OK ». */
  confirmLabel: string;
  /** Appelée à la confirmation ; le dialogue se ferme ensuite. */
  onConfirm: () => void;
};

/**
 * Confirmation d'une action destructive (`role="alertdialog"`), posée en bas d'écran à portée de
 * pouce : action destructive en `late` avec libellé explicite, puis « Annuler », focalisé à
 * l'ouverture. Ni le fond ni Échap ne valident : Échap annule.
 */
export function ConfirmDialog({ open, onOpenChange, ...panel }: ConfirmDialogProps) {
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <AnimatePresence>
        {open ? (
          <ConfirmPanel key="confirm" {...panel} onClose={() => onOpenChange(false)} />
        ) : null}
      </AnimatePresence>
    </AlertDialog.Root>
  );
}

type ConfirmPanelProps = Omit<ConfirmDialogProps, "open" | "onOpenChange"> & {
  onClose: () => void;
};

function ConfirmPanel({ title, description, confirmLabel, onConfirm, onClose }: ConfirmPanelProps) {
  const reduced = useReducedMotionPreference();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const hidden = reduced ? { opacity: 0 } : { opacity: 0, y: 32 };

  return (
    <AlertDialog.Portal keepMounted>
      <AlertDialog.Backdrop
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
      <AlertDialog.Popup
        initialFocus={cancelRef}
        className="fixed inset-x-2 bottom-[max(env(safe-area-inset-bottom),--spacing(2))] z-40 mx-auto flex max-w-md flex-col gap-2 rounded-sheet bg-surface p-4 pt-5 text-center text-label shadow-sheet outline-none"
        render={
          <m.div
            initial={hidden}
            animate={{ opacity: 1, y: 0 }}
            exit={hidden}
            transition={reduced ? REDUCED_FADE : SPRING}
          />
        }
      >
        <AlertDialog.Title className="text-headline font-semibold">{title}</AlertDialog.Title>
        {description ? (
          <AlertDialog.Description className="px-2 text-subhead text-label-2">
            {description}
          </AlertDialog.Description>
        ) : null}
        <div className="mt-3 flex flex-col gap-2">
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
          <AlertDialog.Close
            ref={cancelRef}
            className="inline-flex h-12 items-center justify-center rounded-field bg-surface-2 px-4.5 text-headline font-semibold text-accent active:opacity-70"
          >
            {fr.common.cancel}
          </AlertDialog.Close>
        </div>
      </AlertDialog.Popup>
    </AlertDialog.Portal>
  );
}
