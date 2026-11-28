import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../../../web/components/ui/Button";
import { ConfirmDialog } from "../../../../web/components/ui/ConfirmDialog";
import { ListRow, ListSection } from "../../../../web/components/ui/ListSection";
import { Skeleton } from "../../../../web/components/ui/Skeleton";
import { fr } from "../../../../web/lib/i18n/fr";
import type { InvitationView } from "../../index";
import { InviteSheet } from "./InviteSheet";
import { invitationsQuery, revokeInvitation } from "./queries";

const { household: text } = fr;

type InvitationSectionProps = {
  /** Seuls les admins invitent et révoquent. */
  isAdmin: boolean;
};

/**
 * Sous la liste des membres : « Inviter » (admins, tant que le foyer n'est pas complet) et les
 * invitations en attente, que seuls les admins révoquent.
 */
export function InvitationSection({ isAdmin }: InvitationSectionProps) {
  const query = useQuery(invitationsQuery);
  const [inviting, setInviting] = useState(false);

  if (query.isPending) return <Skeleton className="h-12 w-full rounded-row" />;
  if (query.isError) {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 text-center">
        <p className="text-subhead text-label-2">{text.loadFailed}</p>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {text.retry}
        </Button>
      </div>
    );
  }
  const { invitations, full } = query.data;

  return (
    <>
      {isAdmin && !full ? (
        <>
          <Button variant="secondary" onClick={() => setInviting(true)}>
            {text.invite}
          </Button>
          <InviteSheet open={inviting} onOpenChange={setInviting} />
        </>
      ) : null}
      {isAdmin && full ? (
        <p className="text-center text-subhead text-label-2">{text.full}</p>
      ) : null}
      {invitations.length > 0 ? (
        <ListSection title={text.invitationsSection}>
          {invitations.map((invitation) => (
            <PendingInvitation key={invitation.id} invitation={invitation} isAdmin={isAdmin} />
          ))}
        </ListSection>
      ) : null}
    </>
  );
}

type PendingInvitationProps = { invitation: InvitationView; isAdmin: boolean };

function PendingInvitation({ invitation, isAdmin }: PendingInvitationProps) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const name = invitation.label ?? text.invitationNoName;

  async function revoke() {
    setFailed(false);
    if (await revokeInvitation(invitation.id)) {
      await queryClient.invalidateQueries({ queryKey: invitationsQuery.queryKey });
    } else {
      setFailed(true);
    }
  }

  return (
    <ListRow>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{name}</span>
        <span className="text-footnote text-label-2">
          {text.expiresIn(invitation.expiresInDays)}
        </span>
        {failed ? (
          <span role="alert" className="text-footnote text-label">
            {text.revokeFailed}
          </span>
        ) : null}
      </span>
      {isAdmin ? (
        <>
          <Button
            variant="plain"
            aria-label={`${text.revoke} ${name}`}
            onClick={() => setConfirming(true)}
          >
            {text.revoke}
          </Button>
          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            title={invitation.label ? text.revokeTitle(invitation.label) : text.revokeTitleNoName}
            description={text.revokeDescription}
            confirmLabel={text.revokeConfirm}
            onConfirm={() => void revoke()}
          />
        </>
      ) : null}
    </ListRow>
  );
}
