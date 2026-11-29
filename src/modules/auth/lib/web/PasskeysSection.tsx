import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../../../web/components/ui/Button";
import { ConfirmDialog } from "../../../../web/components/ui/ConfirmDialog";
import { ListRow, ListSection } from "../../../../web/components/ui/ListSection";
import { Skeleton } from "../../../../web/components/ui/Skeleton";
import { fr } from "../../../../web/lib/i18n/fr";
import { relativeTime } from "../../index";
import { addPasskeyOnThisDevice, deletePasskey, type AddPasskeyOutcome } from "./ceremonies";
import { passkeysQuery } from "./queries";

const { passkeys: text } = fr.profile;

type Failure = Extract<AddPasskeyOutcome, { ok: false }>["reason"] | "removeFailed";

const messages: Record<Failure, string> = {
  cancelled: text.errors.cancelled,
  exists: text.errors.exists,
  failed: text.errors.failed,
  removeFailed: text.errors.removeFailed,
};

type Passkey = {
  id: string;
  deviceName: string;
  createdAgoSeconds: number;
  lastUsedAgoSeconds: number | null;
};

/** « Ajoutée il y a 3 jours · dernier usage hier » (ou « jamais utilisée »). */
function describe(passkey: Passkey): string {
  const added = text.added(relativeTime(passkey.createdAgoSeconds));
  const used =
    passkey.lastUsedAgoSeconds === null
      ? text.neverUsed
      : text.lastUsed(relativeTime(passkey.lastUsedAgoSeconds));
  return `${added} · ${used}`;
}

/**
 * Les passkeys du membre : liste (appareil, ajout, dernier usage), ajout sur cet appareil, et
 * suppression avec confirmation, sauf la dernière (le bouton est alors masqué, le serveur refuse).
 */
export function PasskeysSection() {
  const queryClient = useQueryClient();
  const { data, isPending, isError, refetch } = useQuery(passkeysQuery);
  const [failure, setFailure] = useState<Failure | undefined>();
  const [pendingRemoval, setPendingRemoval] = useState<Passkey | undefined>();

  const add = useMutation({
    mutationFn: addPasskeyOnThisDevice,
    onSuccess: async (outcome) => {
      setFailure(outcome.ok ? undefined : outcome.reason);
      await queryClient.invalidateQueries({ queryKey: passkeysQuery.queryKey });
    },
  });
  const remove = useMutation({
    mutationFn: deletePasskey,
    onSuccess: async (done) => {
      setFailure(done ? undefined : "removeFailed");
      await queryClient.invalidateQueries({ queryKey: passkeysQuery.queryKey });
    },
  });

  if (isPending) return <Skeleton className="h-24 w-full rounded-row" />;
  if (isError) {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 text-center">
        <p className="text-subhead text-label-2">{text.errors.loadFailed}</p>
        <Button variant="secondary" onClick={() => void refetch()}>
          {text.retry}
        </Button>
      </div>
    );
  }

  const canRemove = data.length > 1;
  return (
    <div className="flex flex-col gap-3">
      <ListSection title={text.title} footer={text.footer}>
        {data.map((passkey) => (
          <ListRow key={passkey.id}>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">{passkey.deviceName}</span>
              <span className="text-footnote text-label-2">{describe(passkey)}</span>
            </span>
            {canRemove ? (
              <Button
                variant="plain"
                className="h-11 px-2 text-body font-medium"
                aria-label={text.remove(passkey.deviceName)}
                onClick={() => setPendingRemoval(passkey)}
              >
                {text.delete}
              </Button>
            ) : null}
          </ListRow>
        ))}
      </ListSection>
      {failure ? (
        <p role="alert" className="text-center text-subhead text-label">
          {messages[failure]}
        </p>
      ) : null}
      <Button variant="secondary" loading={add.isPending} onClick={() => add.mutate()}>
        {add.isPending ? text.adding : text.add}
      </Button>
      <ConfirmDialog
        open={pendingRemoval !== undefined}
        onOpenChange={(open) => {
          if (!open) setPendingRemoval(undefined);
        }}
        title={text.confirm.title(pendingRemoval?.deviceName ?? "")}
        description={text.confirm.description}
        confirmLabel={text.confirm.action}
        onConfirm={() => {
          if (pendingRemoval) remove.mutate(pendingRemoval.id);
        }}
      />
    </div>
  );
}
