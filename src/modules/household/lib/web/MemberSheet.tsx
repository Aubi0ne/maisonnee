import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Avatar } from "../../../../web/components/ui/Avatar";
import { Button } from "../../../../web/components/ui/Button";
import { ConfirmDialog } from "../../../../web/components/ui/ConfirmDialog";
import { Sheet } from "../../../../web/components/ui/Sheet";
import { Skeleton } from "../../../../web/components/ui/Skeleton";
import { toast } from "../../../../web/components/ui/Toast";
import { fr } from "../../../../web/lib/i18n/fr";
import { useMemberSheet } from "../../../../web/lib/memberSheet";
import { meQuery } from "../../../auth/web";
import { RecoveryLinkAction } from "../../../recovery/web";
import {
  checkMemberAction,
  permittedActions,
  type HouseholdMemberView,
  type Me,
  type Role,
} from "../../index";
import { membersQuery, useMemberChanges, type MemberChangeOutcome } from "./queries";

const { member: text } = fr;

/** « 24 novembre 2026 » (« 1er » le premier du mois) d'après le jour `AAAA-MM-JJ` du serveur. */
function longDay(isoDay: string): string {
  const [year, month, day] = isoDay.split("-").map(Number);
  const name = text.months[(month ?? 1) - 1] ?? "";
  return `${day === 1 ? "1er" : day} ${name} ${year}`;
}

/**
 * La fiche d'un membre (`?membre=<id>`, ouverte depuis une ligne du Foyer) : avatar, nom, rôle,
 * date d'arrivée et, pour un admin, les actions que les règles du domaine permettent. Les autres
 * actions sont masquées, pas grisées.
 */
export function MemberSheet() {
  const sheet = useMemberSheet();
  const { data: me } = useQuery(meQuery);
  const members = useQuery(membersQuery);
  const target = members.data?.find((member) => member.id === sheet.memberId);

  return (
    <Sheet
      open={sheet.memberId !== undefined}
      onOpenChange={(open) => {
        if (!open) sheet.close();
      }}
      title={text.sheetTitle}
      closeLabel={text.close}
    >
      {me && target && members.data ? (
        <MemberContent me={me} target={target} members={members.data} onRemoved={sheet.close} />
      ) : members.isError ? (
        <p role="alert" className="pt-4 text-center text-subhead text-label-2">
          {text.loadFailed}
        </p>
      ) : members.isSuccess ? (
        <p role="alert" className="pt-4 text-center text-subhead text-label-2">
          {text.errors.notFound}
        </p>
      ) : (
        <Skeleton className="mt-2 h-48 w-full rounded-row" />
      )}
    </Sheet>
  );
}

type MemberContentProps = {
  me: Me;
  target: HouseholdMemberView;
  members: readonly HouseholdMemberView[];
  onRemoved: () => void;
};

const failureMessage = {
  last_admin: text.errors.lastAdmin,
  not_found: text.errors.notFound,
  failed: text.errors.failed,
} as const;

function MemberContent({ me, target, members, onRemoved }: MemberContentProps) {
  const changes = useMemberChanges();
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const adminCount = members.filter((member) => member.role === "admin").length;
  const actions = permittedActions(me.member, target, adminCount);
  // Seul le dernier admin, sur sa propre fiche, apprend pourquoi « Rétrograder » est absent.
  const demotion = checkMemberAction(me.member, target, "demote", adminCount);
  const keepsLastAdmin = !demotion.ok && demotion.reason === "last_admin";
  const emoji = target.avatar.kind === "emoji" ? target.avatar.emoji : undefined;

  async function run(action: () => Promise<MemberChangeOutcome>, afterSuccess?: () => void) {
    setBusy(true);
    setError(undefined);
    const outcome = await action();
    setBusy(false);
    if (outcome.ok) afterSuccess?.();
    else setError(failureMessage[outcome.reason]);
  }

  const setRole = (role: Role) => run(() => changes.changeRole(target.id, role));
  const remove = () =>
    run(
      () => changes.remove(target.id),
      () => {
        toast({ message: text.removed(target.name) });
        onRemoved();
      },
    );

  return (
    <div className="flex flex-col gap-6 pt-2">
      <div className="flex flex-col items-center gap-2 text-center">
        <Avatar name={target.name} tint={target.tint} emoji={emoji} size={72} />
        <h2 className="text-title-3 font-semibold">{target.name}</h2>
        <p className="text-subhead text-label-2">{fr.household.role[target.role]}</p>
        <p className="text-footnote text-label-2">{text.joinedOn(longDay(target.joinedOn))}</p>
      </div>
      {keepsLastAdmin ? (
        <p className="text-center text-subhead text-label-2">{text.lastAdmin}</p>
      ) : null}
      {actions.length > 0 ? (
        <div className="flex flex-col gap-3">
          {actions.includes("promote") ? (
            <Button variant="secondary" disabled={busy} onClick={() => void setRole("admin")}>
              {text.promote}
            </Button>
          ) : null}
          {actions.includes("demote") ? (
            <Button variant="secondary" disabled={busy} onClick={() => void setRole("member")}>
              {text.demote}
            </Button>
          ) : null}
          {actions.includes("recover") ? <RecoveryLinkAction memberId={target.id} /> : null}
          {actions.includes("remove") ? (
            <>
              <Button variant="plain" disabled={busy} onClick={() => setConfirmingRemoval(true)}>
                {text.remove(target.name)}
              </Button>
              <ConfirmDialog
                open={confirmingRemoval}
                onOpenChange={setConfirmingRemoval}
                title={text.removeTitle(target.name)}
                description={text.removeDescription(target.name)}
                confirmLabel={text.remove(target.name)}
                onConfirm={() => void remove()}
              />
            </>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-center text-subhead text-label">
          {error}
        </p>
      ) : null}
    </div>
  );
}
