import { useState } from "react";
import { Button } from "../../../../web/components/ui/Button";
import { TextField } from "../../../../web/components/ui/TextField";
import { fr } from "../../../../web/lib/i18n/fr";
import { shareLink } from "../../../../web/lib/share";
import { createRecoveryLink } from "./queries";

const { recoveryLink: text } = fr;

type RecoveryLinkActionProps = { memberId: string };

/**
 * « Générer un lien de récupération » sur la fiche d'un membre : le lien s'affiche une seule fois
 * (il disparaît avec la fiche, seul son hash est stocké) et se partage par « Partager ».
 */
export function RecoveryLinkAction({ memberId }: RecoveryLinkActionProps) {
  const [link, setLink] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function create() {
    setBusy(true);
    setError(undefined);
    const outcome = await createRecoveryLink(memberId);
    setBusy(false);
    if (outcome.ok) setLink(outcome.link);
    else setError(text.errors.failed);
  }

  async function share(url: string) {
    setError(undefined);
    const result = await shareLink({ title: text.shareTitle, url, copiedMessage: text.copied });
    if (result === "failed") setError(text.errors.shareFailed);
  }

  return (
    <div className="flex flex-col gap-3">
      {link === undefined ? (
        <Button variant="secondary" loading={busy} onClick={() => void create()}>
          {busy ? text.creating : text.create}
        </Button>
      ) : (
        <>
          <TextField
            label={text.label}
            help={text.help}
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
    </div>
  );
}
