import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { Toaster } from "./Toast";

type AppShellProps = {
  /** Barre d'onglets fixe en bas d'écran (`TabBar`). */
  tabBar: ReactNode;
  children: ReactNode;
};

/**
 * Coquille de l'app : fond `bg`, safe areas latérales, contenu dégagé sous la barre d'onglets fixe.
 * La safe area du haut est portée par `LargeTitle`, celle du bas par `TabBar`. Monte la zone des
 * toasts (`toast()`), au-dessus de la barre d'onglets.
 */
export function AppShell({ tabBar, children }: AppShellProps) {
  return (
    <div className="min-h-dvh bg-bg pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] text-label">
      <main className="flex min-h-dvh flex-col pb-[calc(var(--tab-bar-height)+--spacing(6))]">
        {children}
      </main>
      {tabBar}
      <Toaster />
    </div>
  );
}

type ScreenContentProps = {
  children: ReactNode;
  className?: string;
};

/** Corps d'un écran sous son `LargeTitle` : marges d'écran de 16 px (20 px dès 390 px). */
export function ScreenContent({ children, className }: ScreenContentProps) {
  return <div className={cn("px-4 min-[390px]:px-5", className)}>{children}</div>;
}
