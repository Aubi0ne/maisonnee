import { ScreenContent } from "../../components/ui/AppShell";
import { EmptyState } from "../../components/ui/EmptyState";
import { LargeTitle } from "../../components/ui/LargeTitle";
import { fr } from "../../lib/i18n/fr";

export function HouseholdScreen() {
  const { title, empty } = fr.household;
  return (
    <>
      <LargeTitle title={title} />
      <ScreenContent className="flex flex-1 items-center justify-center pb-8">
        <EmptyState emoji={empty.emoji} title={empty.title} description={empty.description} />
      </ScreenContent>
    </>
  );
}
