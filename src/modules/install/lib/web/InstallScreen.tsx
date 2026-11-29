import { Link, useNavigate } from "@tanstack/react-router";
import { Share, SquarePlus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "../../../../web/components/ui/Button";
import { ICON_STROKE_WIDTH } from "../../../../web/components/ui/icon";
import { ListRow, ListSection } from "../../../../web/components/ui/ListSection";
import { fr } from "../../../../web/lib/i18n/fr";
import { isIos } from "../../index";
import { promptInstall, useCanPromptInstall } from "./installPrompt";

const { install: text } = fr;

const iconProps = { "aria-hidden": true, strokeWidth: ICON_STROKE_WIDTH, className: "size-6" };

function IosSteps() {
  return (
    <div className="flex flex-col gap-4">
      <ListSection>
        <ListRow>
          <span className="flex-1">1. {text.ios.share}</span>
          <span role="img" aria-label={text.ios.shareIcon} className="text-accent">
            <Share {...iconProps} />
          </span>
        </ListRow>
        <ListRow>
          <span className="flex-1">2. {text.ios.addToHome}</span>
          <span role="img" aria-label={text.ios.addIcon} className="text-accent">
            <SquarePlus {...iconProps} />
          </span>
        </ListRow>
        <ListRow>3. {text.ios.confirm}</ListRow>
      </ListSection>
      <p className="px-4 text-center text-subhead text-label-2">{text.ios.faceId}</p>
    </div>
  );
}

function SkipLink({ variant }: { variant: "plain" | "primary" }) {
  return (
    <Button variant={variant} role="link" render={<Link to="/" replace />} nativeButton={false}>
      {variant === "primary" ? text.continue : text.later}
    </Button>
  );
}

/** `/installer` : dernière étape de l'entrée, installer l'app sur l'écran d'accueil (spec §5.7). */
export function InstallScreen() {
  const navigate = useNavigate();
  const canPrompt = useCanPromptInstall();
  const [installing, setInstalling] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const ios = isIos({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints });

  async function install() {
    setInstalling(true);
    // Une invite en échec vaut un refus : l'événement est consommé, le membre continue sans installer.
    const accepted = await promptInstall().catch(() => false);
    setInstalling(false);
    if (accepted) await navigate({ to: "/", replace: true });
    else setDismissed(true);
  }

  let body: ReactNode;
  if (ios) {
    body = (
      <>
        <IosSteps />
        <SkipLink variant="plain" />
      </>
    );
  } else if (dismissed) {
    body = (
      <div className="flex flex-col gap-6">
        <p role="status" className="text-center text-subhead text-label-2">
          {text.dismissed}
        </p>
        <SkipLink variant="primary" />
      </div>
    );
  } else if (canPrompt || installing) {
    body = (
      <div className="flex flex-col gap-2">
        <Button loading={installing} onClick={() => void install()}>
          {installing ? text.installing : text.install}
        </Button>
        <SkipLink variant="plain" />
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col gap-6">
        <p role="status" className="text-center text-subhead text-label-2">
          {text.unsupported}
        </p>
        <SkipLink variant="primary" />
      </div>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-8 bg-bg px-4 pt-[calc(env(safe-area-inset-top)+--spacing(12))] pb-[calc(env(safe-area-inset-bottom)+--spacing(8))] text-label min-[390px]:px-5">
      <header className="flex flex-col items-center gap-3 text-center">
        <div
          aria-hidden="true"
          className="flex size-19 items-center justify-center rounded-sheet bg-surface text-large-title shadow-1"
        >
          {fr.app.emoji}
        </div>
        <h1 className="text-large-title font-bold tracking-[-0.02em] text-label">{text.title}</h1>
        <p className="max-w-80 text-body text-label-2">{text.intro}</p>
      </header>
      {body}
    </main>
  );
}
