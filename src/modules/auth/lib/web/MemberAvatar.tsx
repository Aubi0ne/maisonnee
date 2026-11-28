import { useQuery } from "@tanstack/react-query";
import { Avatar } from "../../../../web/components/ui/Avatar";
import { meQuery } from "./queries";

/** Avatar du membre connecté (initiales sur sa teinte), pour les actions d'un `LargeTitle`. */
export function MemberAvatar() {
  const { data: me } = useQuery(meQuery);
  if (!me) return null;
  return (
    <Avatar
      name={me.member.name}
      tint={me.member.tint}
      emoji={me.member.avatar.kind === "emoji" ? me.member.avatar.emoji : undefined}
    />
  );
}
