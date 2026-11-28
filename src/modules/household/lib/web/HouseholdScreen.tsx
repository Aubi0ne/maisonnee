import { useQuery } from "@tanstack/react-query";
import { ScreenContent } from "../../../../web/components/ui/AppShell";
import { Avatar } from "../../../../web/components/ui/Avatar";
import { LargeTitle } from "../../../../web/components/ui/LargeTitle";
import { ListRow, ListSection } from "../../../../web/components/ui/ListSection";
import { Skeleton } from "../../../../web/components/ui/Skeleton";
import { fr } from "../../../../web/lib/i18n/fr";
import { MemberAvatar, meQuery } from "../../../auth/web";

export function HouseholdScreen() {
  const { data: me } = useQuery(meQuery);
  const { title, nameLabel, memberSection, role } = fr.household;
  return (
    <>
      <LargeTitle title={title} actions={<MemberAvatar />} />
      <ScreenContent className="flex flex-1 flex-col gap-6 pb-8">
        {me ? (
          <>
            <ListSection title={nameLabel}>
              <ListRow>
                <span className="flex-1 font-medium">{me.household.name}</span>
              </ListRow>
            </ListSection>
            <ListSection title={memberSection}>
              <ListRow>
                <Avatar
                  name={me.member.name}
                  tint={me.member.tint}
                  emoji={me.member.avatar.kind === "emoji" ? me.member.avatar.emoji : undefined}
                  size={44}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{me.member.name}</span>
                  <span className="text-footnote text-label-2">{role[me.member.role]}</span>
                </span>
              </ListRow>
            </ListSection>
          </>
        ) : (
          <Skeleton className="h-32 w-full rounded-row" />
        )}
      </ScreenContent>
    </>
  );
}
