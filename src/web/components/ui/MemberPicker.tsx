import { useRef, type KeyboardEvent } from "react";
import { cn } from "../../lib/cn";
import { Avatar, type MemberTint } from "./Avatar";

export type MemberOption = {
  readonly id: string;
  readonly name: string;
  readonly tint: MemberTint;
  readonly emoji?: string | undefined;
};

type MemberPickerProps = {
  members: readonly MemberOption[];
  value: string;
  onValueChange: (memberId: string) => void;
  /** Nom accessible du groupe (« Owner »). */
  label: string;
  className?: string;
};

const NEXT_KEYS = new Set(["ArrowRight", "ArrowDown"]);
const PREVIOUS_KEYS = new Set(["ArrowLeft", "ArrowUp"]);

/**
 * Choix d'un membre actif du foyer : avatar, teinte et nom, en groupe radio. Flèches (avec
 * bouclage), Début et Fin pour changer de membre ; une seule cible dans l'ordre de tabulation.
 */
export function MemberPicker({
  members,
  value,
  onValueChange,
  label,
  className,
}: MemberPickerProps) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function select(index: number) {
    const member = members[index];
    if (!member) return;
    onValueChange(member.id);
    buttons.current[index]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent, index: number) {
    const last = members.length - 1;
    let next: number | undefined;
    if (NEXT_KEYS.has(event.key)) next = index === last ? 0 : index + 1;
    else if (PREVIOUS_KEYS.has(event.key)) next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  }

  return (
    <div role="radiogroup" aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
      {members.map((member, index) => {
        const checked = member.id === value;
        return (
          <button
            key={member.id}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onValueChange(member.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-full py-1 pr-3 pl-1 text-subhead font-semibold select-none",
              checked ? "bg-accent-soft text-accent" : "bg-surface-2 text-label",
            )}
          >
            <span aria-hidden="true">
              <Avatar name={member.name} tint={member.tint} emoji={member.emoji} size={32} />
            </span>
            <span className="max-w-32 truncate">{member.name}</span>
          </button>
        );
      })}
    </div>
  );
}
