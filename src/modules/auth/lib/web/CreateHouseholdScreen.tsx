import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Button } from "../../../../web/components/ui/Button";
import { ListSection } from "../../../../web/components/ui/ListSection";
import { TextField } from "../../../../web/components/ui/TextField";
import { deviceTimeZone, TimeZonePicker } from "../../../../web/components/ui/TimeZonePicker";
import { fr } from "../../../../web/lib/i18n/fr";
import {
  HOUSEHOLD_NAME_MAX,
  MEMBER_NAME_MAX,
  validateHouseholdName,
  validateMemberName,
} from "../../../household";
import { createHouseholdWithPasskey } from "./ceremonies";
import { setSignedIn } from "./queries";
import { SignedOutLayout } from "./SignedOutLayout";

type FieldErrors = { householdName?: string; memberName?: string; form?: string };

const { errors } = fr.createHousehold;

/** `error` n'accepte pas `undefined` (exactOptionalPropertyTypes) : on ne le passe que s'il existe. */
const errorProp = (message: string | undefined) => (message ? { error: message } : {});

function validate(householdName: string, memberName: string): FieldErrors {
  const result: FieldErrors = {};
  const household = validateHouseholdName(householdName);
  if (!household.ok) {
    result.householdName =
      household.reason === "too_long" ? errors.householdNameTooLong : errors.householdNameEmpty;
  }
  const member = validateMemberName(memberName, []);
  if (!member.ok) {
    result.memberName =
      member.reason === "too_long" ? errors.memberNameTooLong : errors.memberNameEmpty;
  }
  return result;
}

/** `/creer-foyer` : nom du foyer, prénom, fuseau, puis création de la passkey. */
export function CreateHouseholdScreen() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [householdName, setHouseholdName] = useState("");
  const [memberName, setMemberName] = useState("");
  const [timeZone, setTimeZone] = useState(deviceTimeZone);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const { createHousehold: text } = fr;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = validate(householdName, memberName);
    setFieldErrors(invalid);
    if (invalid.householdName || invalid.memberName) return;

    setBusy(true);
    const outcome = await createHouseholdWithPasskey({ householdName, memberName, timeZone });
    setBusy(false);
    if (outcome.ok) {
      setSignedIn(queryClient, outcome.me);
      await navigate({ to: "/installer" });
      return;
    }
    switch (outcome.reason) {
      case "household_exists":
        await navigate({ to: "/bienvenue" });
        return;
      case "invalid_household_name":
        setFieldErrors({ householdName: errors.householdNameEmpty });
        return;
      case "invalid_member_name":
        setFieldErrors({ memberName: errors.memberNameEmpty });
        return;
      case "invalid_time_zone":
        setFieldErrors({ form: errors.timeZone });
        return;
      case "cancelled":
        setFieldErrors({ form: errors.cancelled });
        return;
      case "failed":
        setFieldErrors({ form: errors.failed });
        return;
    }
  }

  return (
    <SignedOutLayout title={text.title} intro={text.intro}>
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
        <TextField
          label={text.householdName.label}
          placeholder={text.householdName.placeholder}
          value={householdName}
          onChange={(event) => setHouseholdName(event.target.value)}
          {...errorProp(fieldErrors.householdName)}
          maxLength={HOUSEHOLD_NAME_MAX}
          autoComplete="off"
          enterKeyHint="next"
        />
        <TextField
          label={text.memberName.label}
          placeholder={text.memberName.placeholder}
          help={text.memberName.help}
          value={memberName}
          onChange={(event) => setMemberName(event.target.value)}
          {...errorProp(fieldErrors.memberName)}
          maxLength={MEMBER_NAME_MAX}
          autoComplete="given-name"
          enterKeyHint="done"
        />
        <ListSection footer={text.timeZoneFooter}>
          <TimeZonePicker value={timeZone} onValueChange={setTimeZone} />
        </ListSection>
        {fieldErrors.form ? (
          <p role="alert" className="text-center text-subhead text-label">
            {fieldErrors.form}
          </p>
        ) : null}
        <Button type="submit" loading={busy}>
          {busy ? text.submitting : text.submit}
        </Button>
      </form>
    </SignedOutLayout>
  );
}
