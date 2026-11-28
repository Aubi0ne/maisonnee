import { useState } from "react";
import { ListRow, ListSection } from "../../../../web/components/ui/ListSection";
import { cn } from "../../../../web/lib/cn";
import { fr } from "../../../../web/lib/i18n/fr";
import { AVATAR_EMOJIS, type AvatarChoice, type Me } from "../../index";
import { useUpdateProfile } from "./queries";

const { avatar: text } = fr.profile;

const choice =
  "inline-flex size-11 items-center justify-center rounded-full bg-surface-2 text-title-3";
const selectedRing = "ring-2 ring-accent ring-inset";

/** Initiales, ou un emoji de la grille fixe : appliqué dès qu'on le touche. */
export function AvatarPicker({ member }: { member: Me["member"] }) {
  const update = useUpdateProfile();
  const [selected, setSelected] = useState<AvatarChoice>(member.avatar);
  const [failed, setFailed] = useState(false);

  async function pick(next: AvatarChoice) {
    const previous = selected;
    setSelected(next);
    const outcome = await update({ avatar: next });
    setFailed(!outcome.ok);
    if (!outcome.ok) setSelected(previous);
  }

  const initials = member.name.trim().slice(0, 1).toLocaleUpperCase("fr");
  return (
    <ListSection
      title={text.label}
      {...(failed ? { footer: <span role="alert">{fr.profile.avatarFailed}</span> } : {})}
    >
      <ListRow>
        <div
          role="radiogroup"
          aria-label={text.label}
          className="grid w-full grid-cols-5 justify-items-center gap-y-2"
        >
          <button
            type="button"
            role="radio"
            aria-checked={selected.kind === "initials"}
            aria-label={text.initials}
            onClick={() => void pick({ kind: "initials" })}
            className={cn(
              choice,
              "text-subhead font-semibold",
              selected.kind === "initials" && selectedRing,
            )}
          >
            {initials}
          </button>
          {AVATAR_EMOJIS.map((emoji) => {
            const checked = selected.kind === "emoji" && selected.emoji === emoji;
            return (
              <button
                key={emoji}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={text.emoji(emoji)}
                onClick={() => void pick({ kind: "emoji", emoji })}
                className={cn(choice, checked && selectedRing)}
              >
                <span aria-hidden="true">{emoji}</span>
              </button>
            );
          })}
        </div>
      </ListRow>
    </ListSection>
  );
}
