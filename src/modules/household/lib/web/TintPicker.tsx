import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { ICON_STROKE_WIDTH } from "../../../../web/components/ui/icon";
import { ListRow, ListSection } from "../../../../web/components/ui/ListSection";
import { cn } from "../../../../web/lib/cn";
import { fr } from "../../../../web/lib/i18n/fr";
import type { Me, Tint } from "../../index";
import { useUpdateProfile } from "./queries";

const { tint: text } = fr.profile;

// Classes statiques (détectées par Tailwind), une par teinte `--member-N`.
const swatches: Record<Tint, string> = {
  1: "bg-member-1",
  2: "bg-member-2",
  3: "bg-member-3",
  4: "bg-member-4",
  5: "bg-member-5",
  6: "bg-member-6",
  7: "bg-member-7",
  8: "bg-member-8",
};

const tintName = (tint: Tint) => text.names[tint - 1] ?? "";

/**
 * Teinte du membre : une ligne dépliable. Seules la teinte actuelle et les teintes libres sont
 * proposées ; si quelqu'un en prend une entre-temps, le serveur répond 409 et le sélecteur se met à
 * jour avec un message calme.
 */
export function TintPicker({ me }: { me: Me }) {
  const update = useUpdateProfile();
  const [expanded, setExpanded] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  const current = me.member.tint;

  async function pick(tint: Tint) {
    if (tint === current) return;
    const outcome = await update({ tint });
    if (outcome.ok) setMessage(undefined);
    else setMessage(outcome.reason === "tint_taken" ? text.taken : text.failed);
  }

  return (
    <ListSection
      title={text.label}
      {...(message ? { footer: <span role="alert">{message}</span> } : {})}
    >
      <ListRow className="p-0">
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={text.toggle(tintName(current))}
          onClick={() => setExpanded((open) => !open)}
          className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left"
        >
          <span aria-hidden="true" className={cn("size-6 rounded-full", swatches[current])} />
          <span className="flex-1 font-medium">{tintName(current)}</span>
          <ChevronDown
            aria-hidden="true"
            strokeWidth={ICON_STROKE_WIDTH}
            className={cn(
              "size-5 text-label-3 transition-transform duration-(--dur-base) motion-reduce:transition-none",
              expanded && "rotate-180",
            )}
          />
        </button>
      </ListRow>
      {expanded ? (
        <ListRow>
          <div
            role="radiogroup"
            aria-label={text.choicesLabel}
            className="flex flex-wrap gap-3 py-1"
          >
            {me.availableTints.map((tint) => (
              <button
                key={tint}
                type="button"
                role="radio"
                aria-checked={tint === current}
                aria-label={tintName(tint)}
                onClick={() => void pick(tint)}
                className={cn(
                  "inline-flex size-11 items-center justify-center rounded-full text-on-accent",
                  swatches[tint],
                  tint === current && "ring-2 ring-label ring-offset-2 ring-offset-surface",
                )}
              >
                {tint === current ? (
                  <Check aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} className="size-5" />
                ) : null}
              </button>
            ))}
          </div>
        </ListRow>
      ) : null}
    </ListSection>
  );
}
