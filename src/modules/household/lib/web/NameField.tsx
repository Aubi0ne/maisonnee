import { useState, type FormEvent } from "react";
import { Button } from "../../../../web/components/ui/Button";
import { TextField } from "../../../../web/components/ui/TextField";
import { fr } from "../../../../web/lib/i18n/fr";
import { MEMBER_NAME_MAX, validateMemberName } from "../../index";
import { useUpdateProfile } from "./queries";

const { name: text } = fr.profile;

const reasons = {
  empty: text.errors.empty,
  too_long: text.errors.tooLong,
  taken: text.errors.taken,
  invalid_member_name: text.errors.empty,
  name_taken: text.errors.taken,
  failed: text.errors.failed,
} as const;

/** Le prénom : enregistré par le bouton ou « Entrée » ; l'erreur s'affiche dans le champ. */
export function NameField({ current }: { current: string }) {
  const update = useUpdateProfile();
  const [value, setValue] = useState(current);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const changed = value.trim() !== current;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!changed) return;
    const checked = validateMemberName(value, []);
    if (!checked.ok) {
      setError(reasons[checked.reason]);
      return;
    }
    setBusy(true);
    const outcome = await update({ name: checked.name });
    setBusy(false);
    if (outcome.ok) {
      setError(undefined);
      setValue(checked.name);
    } else if (outcome.reason === "tint_taken") {
      setError(reasons.failed);
    } else {
      setError(reasons[outcome.reason]);
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      <TextField
        label={text.label}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        {...(error ? { error } : {})}
        maxLength={MEMBER_NAME_MAX}
        autoComplete="given-name"
        enterKeyHint="done"
      />
      <Button type="submit" variant="secondary" loading={busy} disabled={!changed}>
        {busy ? text.saving : text.save}
      </Button>
    </form>
  );
}
