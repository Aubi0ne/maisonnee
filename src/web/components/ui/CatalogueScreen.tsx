import { ScreenContent } from "./AppShell";
import { Avatar, type AvatarSize, type MemberTint } from "./Avatar";
import { Badge, type BadgeKind } from "./Badge";
import { Button, type ButtonVariant } from "./Button";
import { EmptyState } from "./EmptyState";
import { LargeTitle } from "./LargeTitle";
import { ListRow, ListSection } from "./ListSection";
import { SkeletonList } from "./Skeleton";
import { StepRing } from "./StepRing";
import { fr } from "../../lib/i18n/fr";
import {
  ConfirmSection,
  FieldsSection,
  SegmentedSection,
  SelectorsSection,
  SheetSection,
  SwitchesSection,
  TimeZoneSection,
  ToastSection,
} from "./InteractiveSections";

const t = fr.catalogue;
const buttonVariants: readonly ButtonVariant[] = ["primary", "secondary", "plain", "destructive"];
const avatarSizes: readonly AvatarSize[] = [24, 32, 44, 72];
const badgeKinds: readonly BadgeKind[] = ["auto", "manual", "late", "pending"];
const members = t.members.map((member, i) => ({ ...member, tint: (i + 1) as MemberTint }));
const [firstMember, secondMember] = members;

/** Chaque composant de `components/ui` dans tous ses états (revue de design, captures). */
export function CatalogueScreen() {
  return (
    <>
      <LargeTitle
        title={t.title}
        actions={<Avatar name={t.profile} tint={1} emoji="🦊" size={32} />}
      />
      <ScreenContent className="flex flex-col gap-8">
        <ListSection title={t.sections.buttons} footer={t.sections.buttonsFooter}>
          {buttonVariants.map((variant) => (
            <ListRow key={variant}>
              <div className="grid flex-1 grid-cols-2 gap-2">
                <Button variant={variant}>{t.button[variant]}</Button>
                <Button variant={variant} disabled>
                  {t.button[variant]}
                </Button>
                <Button variant={variant} loading className="col-span-2">
                  {t.button[variant]}
                </Button>
              </div>
            </ListRow>
          ))}
        </ListSection>

        <ListSection title={t.sections.avatarTints} footer={t.sections.avatarTintsFooter}>
          <ListRow className="flex-wrap gap-2">
            {members.map((m) => (
              <Avatar key={m.name} name={m.name} tint={m.tint} size={44} />
            ))}
          </ListRow>
          <ListRow className="flex-wrap gap-2">
            {members.map((m) => (
              <Avatar key={m.name} name={m.name} tint={m.tint} emoji={m.emoji} size={44} />
            ))}
          </ListRow>
        </ListSection>

        {firstMember && secondMember ? (
          <ListSection title={t.sections.avatarSizes} footer={t.sections.avatarSizesFooter}>
            {[firstMember, { ...secondMember, emoji: undefined }].map((m) => (
              <ListRow key={m.name} className="gap-4">
                {avatarSizes.map((size) => (
                  <Avatar key={size} name={m.name} tint={m.tint} emoji={m.emoji} size={size} />
                ))}
              </ListRow>
            ))}
          </ListSection>
        ) : null}

        <ListSection title={t.sections.badges}>
          <ListRow className="flex-wrap gap-2">
            {badgeKinds.map((kind) => (
              <Badge key={kind} kind={kind} />
            ))}
          </ListRow>
        </ListSection>

        <ListSection title={t.sections.stepRing} footer={t.sections.stepRingFooter}>
          <ListRow className="flex-wrap items-center gap-4">
            <StepRing done={0} total={3} />
            <StepRing done={1} total={3} late />
            <StepRing done={2} total={3} />
            <StepRing done={3} total={3} size={44} />
          </ListRow>
        </ListSection>

        <ListSection title={t.sections.list} footer={t.sections.listFooter}>
          {t.listRows.map((row, i) => (
            <ListRow key={row.title}>
              <span aria-hidden="true">{row.emoji}</span>
              <span className="flex-1 text-headline font-semibold">{row.title}</span>
              <Badge kind={badgeKinds[i % badgeKinds.length] ?? "auto"} />
            </ListRow>
          ))}
        </ListSection>

        <SheetSection />
        <ToastSection />
        <SegmentedSection />
        <FieldsSection />
        <SelectorsSection />
        <SwitchesSection />
        <TimeZoneSection />
        <ConfirmSection />

        <section className="flex flex-col items-center gap-2">
          <h2 className="self-stretch px-4 text-footnote font-medium tracking-[0.02em] text-label-2 uppercase">
            {t.sections.emptyState}
          </h2>
          <div className="py-6">
            <EmptyState
              emoji={t.empty.emoji}
              title={t.empty.title}
              description={t.empty.description}
              action={<Button>{t.empty.action}</Button>}
            />
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="px-4 text-footnote font-medium tracking-[0.02em] text-label-2 uppercase">
            {t.sections.skeleton}
          </h2>
          <SkeletonList />
        </section>
      </ScreenContent>
    </>
  );
}
