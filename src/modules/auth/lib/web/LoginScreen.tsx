import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { browserSupportsWebAuthnAutofill } from "@simplewebauthn/browser";
import { useEffect, useEffectEvent, useState } from "react";
import { Button } from "../../../../web/components/ui/Button";
import { TextField } from "../../../../web/components/ui/TextField";
import { fr } from "../../../../web/lib/i18n/fr";
import { signInWithPasskey, type SignInOutcome } from "./ceremonies";
import { setSignedIn } from "./queries";
import { SignedOutLayout } from "./SignedOutLayout";

type Failure = Extract<SignInOutcome, { ok: false }>["reason"];

const messages: Record<Exclude<Failure, "aborted">, string> = {
  cancelled: fr.login.cancelled,
  unknown_passkey: fr.login.unknownPasskey,
  failed: fr.login.failed,
};

/**
 * `/connexion` : connexion sans identifiant. Quand le navigateur sait proposer les passkeys dans
 * l'autoremplissage (médiation conditionnelle), le champ `username webauthn` les liste ; le bouton
 * reste le chemin explicite. En cas d'annulation ou d'échec : message calme, on peut réessayer.
 */
export function LoginScreen() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [autofill, setAutofill] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Exclude<Failure, "aborted"> | undefined>();
  const [attempted, setAttempted] = useState(false);

  const handle = useEffectEvent(async (outcome: SignInOutcome) => {
    if (outcome.ok) {
      setSignedIn(queryClient, outcome.me);
      await navigate({ to: "/" });
      return;
    }
    // Une cérémonie relancée par une autre (bouton pendant l'autoremplissage) n'est pas un échec.
    if (outcome.reason === "aborted") return;
    setBusy(false);
    setFailure(outcome.reason);
  });

  // Une seule cérémonie conditionnelle à l'ouverture de l'écran.
  useEffect(() => {
    let active = true;
    void (async () => {
      if (!(await browserSupportsWebAuthnAutofill()) || !active) return;
      setAutofill(true);
      const outcome = await signInWithPasskey({ autofill: true });
      if (active) await handle(outcome);
    })();
    return () => {
      active = false;
    };
  }, []);

  function signIn() {
    setBusy(true);
    setFailure(undefined);
    setAttempted(true);
    void signInWithPasskey({ autofill: false }).then(handle);
  }

  return (
    <SignedOutLayout title={fr.login.title} intro={fr.login.intro}>
      <div className="flex flex-col gap-4">
        {autofill ? (
          <TextField
            label={fr.login.autofillLabel}
            help={fr.login.autofillHelp}
            autoComplete="username webauthn"
            name="username"
            defaultValue=""
          />
        ) : null}
        {failure ? (
          <p role="alert" className="text-center text-subhead text-label">
            {messages[failure]}
          </p>
        ) : null}
        <Button onClick={signIn} loading={busy}>
          {busy ? fr.login.signingIn : attempted ? fr.login.retry : fr.login.signIn}
        </Button>
        <Link
          to="/bienvenue"
          className="inline-flex min-h-11 items-center justify-center rounded-field text-subhead font-medium text-accent"
        >
          {fr.login.back}
        </Link>
      </div>
    </SignedOutLayout>
  );
}
