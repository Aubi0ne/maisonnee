import { Avatar as BaseAvatar } from "@base-ui/react/avatar";
import { cn } from "../../lib/cn";

export type AvatarSize = 24 | 32 | 44 | 72;
/** Teinte du membre (`--member-1` … `--member-8`). */
export type MemberTint = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

// Classes statiques (détectées par Tailwind) : la teinte passe par `--avatar-tint`.
// Mélanges en oklab, pas en oklch : `--surface` est achromatique mais porte une teinte explicite
// (0° en clair, 270° en sombre) que l'interpolation oklch tirerait vers le rose ou le violet.
const tints: Record<MemberTint, string> = {
  1: "[--avatar-tint:var(--member-1)]",
  2: "[--avatar-tint:var(--member-2)]",
  3: "[--avatar-tint:var(--member-3)]",
  4: "[--avatar-tint:var(--member-4)]",
  5: "[--avatar-tint:var(--member-5)]",
  6: "[--avatar-tint:var(--member-6)]",
  7: "[--avatar-tint:var(--member-7)]",
  8: "[--avatar-tint:var(--member-8)]",
};

const sizes: Record<AvatarSize, { box: string; initials: string; emoji: string }> = {
  24: { box: "size-6 ring-1", initials: "text-caption", emoji: "text-caption" },
  32: { box: "size-8 ring-2", initials: "text-caption", emoji: "text-subhead" },
  44: { box: "size-11 ring-2", initials: "text-subhead", emoji: "text-title-3" },
  72: { box: "size-18 ring-2", initials: "text-title-2", emoji: "text-large-title" },
};

type AvatarProps = {
  /** Nom du membre : libellé accessible et source des initiales. */
  name: string;
  tint: MemberTint;
  /** Emoji choisi par le membre ; à défaut, ses initiales. */
  emoji?: string | undefined;
  size?: AvatarSize;
  className?: string;
};

/** Avatar d'un membre : emoji ou initiales sur sa teinte, annoncé par son nom. */
export function Avatar({ name, tint, emoji, size = 32, className }: AvatarProps) {
  const sizing = sizes[size];
  return (
    <BaseAvatar.Root
      role="img"
      aria-label={name}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--avatar-tint)_22%,var(--surface))] font-semibold text-label ring-[color-mix(in_oklab,var(--avatar-tint)_70%,transparent)] ring-inset select-none",
        tints[tint],
        sizing.box,
        emoji ? sizing.emoji : sizing.initials,
        className,
      )}
    >
      <BaseAvatar.Fallback aria-hidden="true">{emoji ?? initials(name)}</BaseAvatar.Fallback>
    </BaseAvatar.Root>
  );
}

/** « Alex Martin » → « AM », « Léa » → « L » (deux mots au plus). */
function initials(name: string): string {
  return name
    .trim()
    .split(/[\s-]+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toLocaleUpperCase("fr");
}
