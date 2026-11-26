import { Link } from "@tanstack/react-router";
import { CalendarDays, House, ListChecks, Sun, type LucideIcon } from "lucide-react";
import { fr } from "../../lib/i18n/fr";
import { ICON_STROKE_WIDTH } from "./icon";

type Tab = {
  to: "/" | "/taches" | "/agenda" | "/foyer";
  label: string;
  icon: LucideIcon;
};

const tabs: readonly Tab[] = [
  { to: "/", label: fr.tabs.today, icon: Sun },
  { to: "/taches", label: fr.tabs.tasks, icon: ListChecks },
  { to: "/agenda", label: fr.tabs.agenda, icon: CalendarDays },
  { to: "/foyer", label: fr.tabs.household, icon: House },
];

/**
 * Navigation principale : 4 onglets fixes en bas d'écran, matériau flou, safe area du bas.
 * L'onglet actif porte `aria-current="page"` (posé par le `Link` du routeur, liens profonds compris).
 * Le changement d'onglet passe par la View Transitions API (fondu croisé, cf. app.css).
 */
export function TabBar() {
  return (
    <nav
      aria-label={fr.tabs.label}
      className="material-bar fixed inset-x-0 bottom-0 z-20 h-(--tab-bar-height) border-t-(length:--hairline) border-separator pt-1.5 pr-[max(env(safe-area-inset-right),--spacing(2))] pb-[max(env(safe-area-inset-bottom),--spacing(1.5))] pl-[max(env(safe-area-inset-left),--spacing(2))]"
    >
      <ul className="grid grid-cols-4">
        {tabs.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <Link
              to={to}
              viewTransition
              activeOptions={{ exact: true }}
              className="flex h-12 flex-col items-center justify-center gap-0.5 rounded-field text-caption font-medium text-label-2 aria-[current=page]:text-accent"
            >
              <Icon aria-hidden="true" className="size-6" strokeWidth={ICON_STROKE_WIDTH} />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
