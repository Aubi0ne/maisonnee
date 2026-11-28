import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "../../../../web/components/ui/Button";
import { fr } from "../../../../web/lib/i18n/fr";
import { logout } from "./ceremonies";
import { setSignedIn } from "./queries";

/** « Se déconnecter » (dans le profil) : ferme la session de cet appareil seulement, puis retourne à `/bienvenue`. */
export function LogoutButton() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setBusy(true);
    setFailed(false);
    const done = await logout().catch(() => false);
    if (!done) {
      setBusy(false);
      setFailed(true);
      return;
    }
    queryClient.clear();
    setSignedIn(queryClient, null);
    await navigate({ to: "/bienvenue" });
  }

  return (
    <div className="flex flex-col gap-2">
      {failed ? (
        <p role="alert" className="text-center text-subhead text-label">
          {fr.profile.logoutFailed}
        </p>
      ) : null}
      <Button variant="secondary" loading={busy} onClick={() => void signOut()}>
        {busy ? fr.profile.loggingOut : fr.profile.logout}
      </Button>
    </div>
  );
}
