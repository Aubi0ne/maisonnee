import { ScreenContent } from "../../../../web/components/ui/AppShell";
import { EmptyState } from "../../../../web/components/ui/EmptyState";
import { LargeTitle } from "../../../../web/components/ui/LargeTitle";
import { fr } from "../../../../web/lib/i18n/fr";
import { MemberAvatar } from "../../../auth/web";

export function AgendaScreen() {
  const { title, empty } = fr.agenda;
  return (
    <>
      <LargeTitle title={title} actions={<MemberAvatar />} />
      <ScreenContent className="flex flex-1 items-center justify-center pb-8">
        <EmptyState emoji={empty.emoji} title={empty.title} description={empty.description} />
      </ScreenContent>
    </>
  );
}
