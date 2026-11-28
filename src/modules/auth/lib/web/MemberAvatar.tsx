import { useQuery } from "@tanstack/react-query";
import { Avatar } from "../../../../web/components/ui/Avatar";
import { fr } from "../../../../web/lib/i18n/fr";
import { useProfileSheet } from "../../../../web/lib/profileSheet";
import { meQuery } from "./queries";

/**
 * Avatar du membre connecté (emoji ou initiales sur sa teinte), pour les actions d'un `LargeTitle` :
 * c'est le bouton qui ouvre son profil (`?profil`).
 */
export function MemberAvatar() {
  const { data: me } = useQuery(meQuery);
  const profile = useProfileSheet();
  if (!me) return null;
  const { name, tint, avatar } = me.member;
  return (
    <button
      type="button"
      aria-label={fr.profile.open}
      aria-haspopup="dialog"
      onClick={profile.show}
      className="inline-flex size-11 items-center justify-center rounded-full active:opacity-70"
    >
      <Avatar name={name} tint={tint} emoji={avatar.kind === "emoji" ? avatar.emoji : undefined} />
    </button>
  );
}
