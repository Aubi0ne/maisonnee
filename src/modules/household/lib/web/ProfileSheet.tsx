import { useQuery } from "@tanstack/react-query";
import { Avatar } from "../../../../web/components/ui/Avatar";
import { Sheet } from "../../../../web/components/ui/Sheet";
import { Skeleton } from "../../../../web/components/ui/Skeleton";
import { fr } from "../../../../web/lib/i18n/fr";
import { useProfileSheet } from "../../../../web/lib/profileSheet";
import { LogoutButton, meQuery, PasskeysSection } from "../../../auth/web";
import type { Me } from "../../index";
import { AvatarPicker } from "./AvatarPicker";
import { NameField } from "./NameField";
import { ThemePicker } from "./ThemePicker";
import { TintPicker } from "./TintPicker";

/**
 * Le profil (spec §5.5), monté une fois par la coquille de l'app : la sheet s'ouvre par `?profil`
 * (avatar de l'en-tête) et se ferme par « retour ».
 */
export function ProfileHost() {
  const { data: me } = useQuery(meQuery);
  const profile = useProfileSheet();

  return (
    <Sheet
      open={profile.open}
      onOpenChange={(open) => {
        if (!open) profile.close();
      }}
      title={fr.profile.title}
      closeLabel={fr.profile.close}
    >
      {me ? <ProfileContent me={me} /> : <Skeleton className="mt-2 h-48 w-full rounded-row" />}
    </Sheet>
  );
}

function ProfileContent({ me }: { me: Me }) {
  const { member } = me;
  const emoji = member.avatar.kind === "emoji" ? member.avatar.emoji : undefined;
  return (
    <div className="flex flex-col gap-6 pt-2">
      <div className="flex flex-col items-center gap-2">
        <Avatar name={member.name} tint={member.tint} emoji={emoji} size={72} />
        <p className="text-title-3 font-semibold">{member.name}</p>
      </div>
      <NameField current={member.name} />
      <AvatarPicker member={member} />
      <TintPicker me={me} />
      <ThemePicker current={member.theme} />
      <PasskeysSection />
      <LogoutButton />
    </div>
  );
}
