import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Button } from "../../../../web/components/ui/Button";
import { SegmentedControl } from "../../../../web/components/ui/SegmentedControl";
import { Skeleton } from "../../../../web/components/ui/Skeleton";
import { TextField } from "../../../../web/components/ui/TextField";
import { fr } from "../../../../web/lib/i18n/fr";
import { meQuery, setSignedIn, SignedOutLayout } from "../../../auth/web";
import { AVATAR_EMOJIS, MEMBER_NAME_MAX, validateMemberName, type Me } from "../../../household";
import type { JoinPreview } from "../../index";
import { joinWithPasskey, type JoinOutcome } from "./ceremonies";
import { EmojiGrid } from "./EmojiGrid";
import { previewInvitation } from "./queries";

const { join: text } = fr;

/** `/rejoindre#<jeton>` : le jeton vient du fragment (jamais envoyé dans une URL). */
export function JoinScreen() {
  const [token] = useState(() => window.location.hash.slice(1));
  const me = useQuery(meQuery);

  if (me.isPending) return <JoinSkeleton />;
  if (me.data) return <AlreadyMember />;
  return <InvitationGate token={token} />;
}

function JoinSkeleton() {
  return (
    <SignedOutLayout title={text.title}>
      <div role="status" aria-label={text.loading}>
        <Skeleton className="h-12 w-full rounded-field" />
      </div>
    </SignedOutLayout>
  );
}

/** Un appareil déjà connecté n'entre pas dans un second foyer (ADR 0011). */
function AlreadyMember() {
  const { alreadyMember } = text;
  return (
    <SignedOutLayout title={alreadyMember.title} intro={alreadyMember.description}>
      <Button role="link" render={<Link to="/" />} nativeButton={false}>
        {alreadyMember.openApp}
      </Button>
    </SignedOutLayout>
  );
}

function InvitationGate({ token }: { token: string }) {
  const preview = useQuery({
    queryKey: ["join-preview", token],
    queryFn: () => previewInvitation(token),
    enabled: token.length > 0,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
  });

  if (token.length === 0) return <InvalidInvitation reason="invitation_not_found" />;
  if (preview.isPending) return <JoinSkeleton />;
  if (preview.data?.ok) return <JoinForm token={token} preview={preview.data.preview} />;
  return (
    <InvalidInvitation
      reason={preview.data?.reason ?? "unavailable"}
      onRetry={() => void preview.refetch()}
    />
  );
}

type InvalidReason = keyof Omit<typeof text.invalid, "retry">;

function InvalidInvitation({ reason, onRetry }: { reason: InvalidReason; onRetry?: () => void }) {
  return (
    <SignedOutLayout title={text.title}>
      <div role="alert" className="flex flex-col items-center gap-4 text-center">
        <p className="text-body text-label">{text.invalid[reason]}</p>
        {reason === "unavailable" && onRetry ? (
          <Button variant="secondary" onClick={onRetry}>
            {text.invalid.retry}
          </Button>
        ) : null}
      </div>
    </SignedOutLayout>
  );
}

type FieldErrors = { name?: string; form?: string };

const failureMessage = {
  name_taken: text.errors.nameTaken,
  invalid_member_name: text.errors.nameEmpty,
  household_full: text.errors.full,
  cancelled: text.errors.cancelled,
  failed: text.errors.failed,
  invalid_avatar: text.errors.failed,
  invitation_not_found: text.invalid.invitation_not_found,
  invitation_expired: text.invalid.invitation_expired,
  invitation_revoked: text.invalid.invitation_revoked,
  invitation_used: text.invalid.invitation_used,
} as const;

/** Où afficher l'échec : dans le champ du nom, ou en message du formulaire. */
function errorsOf(reason: Extract<JoinOutcome, { ok: false }>["reason"]): FieldErrors {
  return reason === "name_taken" || reason === "invalid_member_name"
    ? { name: failureMessage[reason] }
    : { form: failureMessage[reason] };
}

const errorProp = (message: string | undefined) => (message ? { error: message } : {});

function nameError(name: string): string | undefined {
  const checked = validateMemberName(name, []);
  if (checked.ok) return undefined;
  return checked.reason === "too_long" ? text.errors.nameTooLong : text.errors.nameEmpty;
}

type JoinFormProps = { token: string; preview: JoinPreview };

function JoinForm({ token, preview }: JoinFormProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState(preview.label ?? "");
  const [avatar, setAvatar] = useState<"initials" | "emoji">("initials");
  const [emoji, setEmoji] = useState(AVATAR_EMOJIS[0] ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = nameError(name);
    setErrors(invalid ? { name: invalid } : {});
    if (invalid) return;

    setBusy(true);
    const outcome = await joinWithPasskey({
      token,
      name,
      ...(avatar === "emoji" ? { emoji } : {}),
    });
    setBusy(false);
    if (!outcome.ok) {
      setErrors(errorsOf(outcome.reason));
      return;
    }
    signIn(outcome.me);
    await navigate({ to: "/" });
  }

  function signIn(me: Me) {
    setSignedIn(queryClient, me);
  }

  return (
    <SignedOutLayout
      title={text.title}
      intro={
        preview.invitedBy.name
          ? text.intro(preview.invitedBy.name, preview.household.name)
          : text.introAnonymous(preview.household.name)
      }
    >
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
        <TextField
          label={text.name.label}
          placeholder={text.name.placeholder}
          help={text.name.help}
          value={name}
          onChange={(event) => setName(event.target.value)}
          {...errorProp(errors.name)}
          maxLength={MEMBER_NAME_MAX}
          autoComplete="given-name"
          enterKeyHint="done"
        />
        <div className="flex flex-col gap-3">
          <SegmentedControl
            label={text.avatar.label}
            value={avatar}
            onValueChange={setAvatar}
            options={[
              { value: "initials", label: text.avatar.initials },
              { value: "emoji", label: text.avatar.emoji },
            ]}
          />
          {avatar === "emoji" ? (
            <EmojiGrid
              label={text.avatar.gridLabel}
              emojis={AVATAR_EMOJIS}
              value={emoji}
              onValueChange={setEmoji}
            />
          ) : null}
        </div>
        {errors.form ? (
          <p role="alert" className="text-center text-subhead text-label">
            {errors.form}
          </p>
        ) : null}
        <Button type="submit" loading={busy}>
          {busy ? text.submitting : text.submit}
        </Button>
      </form>
    </SignedOutLayout>
  );
}
