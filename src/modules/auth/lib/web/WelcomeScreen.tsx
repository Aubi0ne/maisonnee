import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Button } from "../../../../web/components/ui/Button";
import { Skeleton } from "../../../../web/components/ui/Skeleton";
import { fr } from "../../../../web/lib/i18n/fr";
import { instanceQuery } from "./queries";
import { SignedOutLayout } from "./SignedOutLayout";

/** `/bienvenue` : créer son foyer sur une instance vide, sinon se connecter. */
export function WelcomeScreen() {
  const instance = useQuery(instanceQuery);
  const { welcome } = fr;

  return (
    <SignedOutLayout title={welcome.title} intro={welcome.tagline}>
      {instance.isPending ? (
        <div role="status" aria-label={fr.common.loading}>
          <Skeleton className="h-12 w-full rounded-field" />
        </div>
      ) : instance.isError ? (
        <div role="alert" className="flex flex-col items-center gap-3 text-center">
          <p className="text-subhead text-label-2">{welcome.unavailable}</p>
          <Button variant="secondary" onClick={() => void instance.refetch()}>
            {welcome.retry}
          </Button>
        </div>
      ) : instance.data.hasHousehold ? (
        <div className="flex flex-col gap-4 text-center">
          <Button role="link" render={<Link to="/connexion" />} nativeButton={false}>
            {welcome.signIn}
          </Button>
          <p className="text-subhead text-label-2">{welcome.joinHint}</p>
        </div>
      ) : (
        <Button role="link" render={<Link to="/creer-foyer" />} nativeButton={false}>
          {welcome.createHousehold}
        </Button>
      )}
    </SignedOutLayout>
  );
}
