import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "../../../../web/components/ui/Button";
import { Skeleton } from "../../../../web/components/ui/Skeleton";
import { fr } from "../../../../web/lib/i18n/fr";
import { meQuery, setSignedIn, SignedOutLayout } from "../../../auth/web";
import { recoverWithPasskey, type RecoverOutcome } from "./ceremonies";
import { previewRecovery } from "./queries";

const { recovery: text } = fr;

/** `/recuperation#<jeton>` : le jeton vient du fragment (jamais envoyé dans une URL). */
export function RecoveryScreen() {
  const [token] = useState(() => window.location.hash.slice(1));
  const me = useQuery(meQuery);

  if (me.isPending) return <RecoverySkeleton />;
  if (me.data) return <SignOutFirst />;
  return <RecoveryGate token={token} />;
}

function RecoverySkeleton() {
  return (
    <SignedOutLayout title={text.title}>
      <div role="status" aria-label={text.loading}>
        <Skeleton className="h-12 w-full rounded-field" />
      </div>
    </SignedOutLayout>
  );
}

/** Un appareil déjà connecté ne se récupère pas : on se déconnecte d'abord (profil). */
function SignOutFirst() {
  const { signOutFirst } = text;
  return (
    <SignedOutLayout title={signOutFirst.title} intro={signOutFirst.description}>
      <Button role="link" render={<Link to="/" />} nativeButton={false}>
        {signOutFirst.openApp}
      </Button>
    </SignedOutLayout>
  );
}

function RecoveryGate({ token }: { token: string }) {
  const preview = useQuery({
    queryKey: ["recovery-preview", token],
    queryFn: () => previewRecovery(token),
    enabled: token.length > 0,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
  });

  if (token.length === 0) return <InvalidLink reason="recovery_not_found" />;
  if (preview.isPending) return <RecoverySkeleton />;
  if (preview.data?.ok)
    return <RecoverForm token={token} name={preview.data.preview.member.name} />;
  return (
    <InvalidLink
      reason={preview.data?.reason ?? "unavailable"}
      onRetry={() => void preview.refetch()}
    />
  );
}

type InvalidReason = keyof Omit<typeof text.invalid, "retry">;

/** Message calme : pas de rouge, une phrase qui dit quoi faire. */
function InvalidLink({ reason, onRetry }: { reason: InvalidReason; onRetry?: () => void }) {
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

const failureMessage = {
  cancelled: text.errors.cancelled,
  passkey_exists: text.errors.exists,
  failed: text.errors.failed,
  recovery_not_found: text.invalid.recovery_not_found,
  recovery_expired: text.invalid.recovery_expired,
  recovery_used: text.invalid.recovery_used,
} as const satisfies Record<Extract<RecoverOutcome, { ok: false }>["reason"], string>;

function RecoverForm({ token, name }: { token: string; name: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit() {
    setBusy(true);
    setError(undefined);
    const outcome = await recoverWithPasskey(token);
    setBusy(false);
    if (!outcome.ok) {
      setError(failureMessage[outcome.reason]);
      return;
    }
    setSignedIn(queryClient, outcome.me);
    await navigate({ to: "/" });
  }

  return (
    <SignedOutLayout title={text.hello(name)} intro={text.intro}>
      <div className="flex flex-col gap-6">
        {error ? (
          <p role="alert" className="text-center text-subhead text-label">
            {error}
          </p>
        ) : null}
        <Button loading={busy} onClick={() => void submit()}>
          {busy ? text.submitting : text.submit}
        </Button>
      </div>
    </SignedOutLayout>
  );
}
