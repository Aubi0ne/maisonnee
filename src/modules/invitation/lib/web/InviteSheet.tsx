import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "../../../../web/components/ui/Button";
import { Sheet } from "../../../../web/components/ui/Sheet";
import { TextField } from "../../../../web/components/ui/TextField";
import { toast } from "../../../../web/components/ui/Toast";
import { fr } from "../../../../web/lib/i18n/fr";
import { INVITATION_LABEL_MAX } from "../../index";
import { createInvitationLink, invitationsQuery } from "./queries";

const { invitation: text } = fr;

type InviteSheetProps = { open: boolean; onOpenChange: (open: boolean) => void };

/** Sheet d'invitation : « Pour qui ? » puis « Créer le lien », que l'on partage (une seule fois). */
export function InviteSheet({ open, onOpenChange }: InviteSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={text.sheetTitle}>
      <InviteForm onDone={() => onOpenChange(false)} />
    </Sheet>
  );
}

/** Partage natif (Web Share API) ou, à défaut, copie dans le presse-papiers. */
async function shareLink(link: string): Promise<"done" | "cancelled" | "failed"> {
  try {
    if (typeof navigator.share === "function") {
      await navigator.share({ title: text.shareTitle, url: link });
      return "done";
    }
    await navigator.clipboard.writeText(link);
    toast({ message: text.copied });
    return "done";
  } catch (error) {
    return error instanceof Error && error.name === "AbortError" ? "cancelled" : "failed";
  }
}

const errorMessage = {
  full: text.errors.full,
  too_long: text.errors.tooLong,
  failed: text.errors.failed,
} as const;

/** Le contenu monte à l'ouverture et se démonte à la fermeture : le lien disparaît avec la sheet. */
function InviteForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [label, setLabel] = useState("");
  const [link, setLink] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    const outcome = await createInvitationLink(label);
    setBusy(false);
    if (!outcome.ok) {
      setError(errorMessage[outcome.reason]);
      return;
    }
    setLink(outcome.link);
    await queryClient.invalidateQueries({ queryKey: invitationsQuery.queryKey });
  }

  async function share(url: string) {
    setError(undefined);
    const result = await shareLink(url);
    if (result === "done") onDone();
    else if (result === "failed") setError(text.errors.shareFailed);
  }

  return (
    <form noValidate onSubmit={(event) => void create(event)} className="flex flex-col gap-5 pt-2">
      <TextField
        label={text.label}
        placeholder={text.placeholder}
        help={text.help}
        value={label}
        onChange={(event) => setLabel(event.target.value)}
        maxLength={INVITATION_LABEL_MAX}
        autoComplete="off"
        enterKeyHint="done"
        readOnly={link !== undefined}
      />
      {link === undefined ? (
        <Button type="submit" loading={busy}>
          {busy ? text.creating : text.create}
        </Button>
      ) : (
        <>
          <TextField
            label={text.linkLabel}
            help={text.linkHelp}
            value={link}
            readOnly
            onFocus={(event) => event.target.select()}
          />
          <Button type="button" onClick={() => void share(link)}>
            {text.share}
          </Button>
        </>
      )}
      {error ? (
        <p role="alert" className="text-center text-subhead text-label">
          {error}
        </p>
      ) : null}
    </form>
  );
}
