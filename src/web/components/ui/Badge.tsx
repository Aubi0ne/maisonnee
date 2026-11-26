import { fr } from "../../lib/i18n/fr";

/** `auto` 🤖 / `manual` 🧠 (déclenchement), `late` ⏰ en retard, `pending` à valider. */
export type BadgeKind = "auto" | "manual" | "late" | "pending";

const base =
  "inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-caption font-medium whitespace-nowrap";

/**
 * Pastille d'information d'une tâche. Le déclenchement est un emoji avec libellé accessible,
 * jamais une couleur seule ; le retard reste calme (fond `late-soft`, texte `label`).
 */
export function Badge({ kind }: { kind: BadgeKind }) {
  switch (kind) {
    case "auto":
    case "manual":
      return (
        <span className={`${base} bg-surface-2 text-label-2`}>
          <span role="img" aria-label={fr.badge[kind]}>
            {kind === "auto" ? "🤖" : "🧠"}
          </span>
        </span>
      );
    case "late":
      return (
        <span className={`${base} bg-late-soft text-label`}>
          <span aria-hidden="true">⏰</span>
          {fr.badge.late}
        </span>
      );
    case "pending":
      return <span className={`${base} bg-accent-soft text-accent`}>{fr.badge.pending}</span>;
  }
}
