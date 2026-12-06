import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { ScreenContent } from "../../../../web/components/ui/AppShell";
import { Avatar } from "../../../../web/components/ui/Avatar";
import { Button } from "../../../../web/components/ui/Button";
import { ICON_STROKE_WIDTH } from "../../../../web/components/ui/icon";
import { LargeTitle } from "../../../../web/components/ui/LargeTitle";
import { ListRow, ListSection } from "../../../../web/components/ui/ListSection";
import { Skeleton } from "../../../../web/components/ui/Skeleton";
import { fr } from "../../../../web/lib/i18n/fr";
import { useMemberSheet } from "../../../../web/lib/memberSheet";
import { useSettingsSheet } from "../../../../web/lib/settingsSheet";
import { MemberAvatar, meQuery } from "../../../auth/web";
import { InvitationSection } from "../../../invitation/web";
import type { Me } from "../../index";
import { MemberSheet } from "./MemberSheet";
import { membersQuery } from "./queries";
import { SettingsSheet } from "./SettingsSheet";

/** « 21 h – 8 h · Tout autre membre » : les réglages visibles sans ouvrir la sheet. */
function settingsSummary(me: Me): string {
  const { quietHours, validationRule } = me.household;
  const { settings } = fr.household;
  return `${settings.summary(quietHours.startHour, quietHours.endHour)} · ${settings.validation.rules[validationRule].label}`;
}

export function HouseholdScreen() {
  const { data: me } = useQuery(meQuery);
  const members = useQuery(membersQuery);
  const memberSheet = useMemberSheet();
  const settingsSheet = useSettingsSheet();
  const { title, nameLabel, memberSection, role, openMember, settings } = fr.household;
  return (
    <>
      <LargeTitle title={title} actions={<MemberAvatar />} />
      <ScreenContent className="flex flex-1 flex-col gap-6 pb-8">
        {me ? (
          <ListSection title={nameLabel}>
            <ListRow>
              <span className="flex-1 font-medium">{me.household.name}</span>
            </ListRow>
          </ListSection>
        ) : (
          <Skeleton className="h-12 w-full rounded-row" />
        )}
        {me ? (
          <ListSection title={settings.section}>
            <ListRow className="p-0">
              <div className="relative flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left active:opacity-70">
                <button
                  type="button"
                  aria-label={settings.open}
                  aria-haspopup="dialog"
                  onClick={settingsSheet.show}
                  className="absolute inset-0 focus-visible:-outline-offset-2"
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">{settings.open}</span>
                  <span className="truncate text-footnote text-label-2">{settingsSummary(me)}</span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  strokeWidth={ICON_STROKE_WIDTH}
                  className="size-5 shrink-0 text-label-3"
                />
              </div>
            </ListRow>
          </ListSection>
        ) : null}
        {members.isError ? (
          <div role="alert" className="flex flex-col items-center gap-3 text-center">
            <p className="text-subhead text-label-2">{fr.household.loadFailed}</p>
            <Button variant="secondary" onClick={() => void members.refetch()}>
              {fr.household.retry}
            </Button>
          </div>
        ) : members.data ? (
          <ListSection title={memberSection}>
            {members.data.map((member) => (
              <ListRow key={member.id} className="p-0">
                <div className="relative flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left active:opacity-70">
                  <button
                    type="button"
                    aria-label={openMember(member.name)}
                    aria-haspopup="dialog"
                    onClick={() => memberSheet.show(member.id)}
                    className="absolute inset-0 focus-visible:-outline-offset-2"
                  />
                  <Avatar
                    name={member.name}
                    tint={member.tint}
                    emoji={member.avatar.kind === "emoji" ? member.avatar.emoji : undefined}
                    size={44}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium">{member.name}</span>
                    <span className="text-footnote text-label-2">{role[member.role]}</span>
                  </span>
                </div>
              </ListRow>
            ))}
          </ListSection>
        ) : (
          <Skeleton className="h-32 w-full rounded-row" />
        )}
        {me ? <InvitationSection isAdmin={me.member.role === "admin"} /> : null}
      </ScreenContent>
      <MemberSheet />
      <SettingsSheet />
    </>
  );
}
