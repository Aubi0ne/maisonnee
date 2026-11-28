import { useState } from "react";
import { ListRow, ListSection } from "../../../../web/components/ui/ListSection";
import { SegmentedControl } from "../../../../web/components/ui/SegmentedControl";
import { toast } from "../../../../web/components/ui/Toast";
import { fr } from "../../../../web/lib/i18n/fr";
import { applyTheme } from "../../../../web/lib/theme";
import type { Theme } from "../../index";
import { useUpdateProfile } from "./queries";

const { theme: text } = fr.profile;

/**
 * Auto / Clair / Sombre : appliqué tout de suite, puis enregistré sur le membre côté serveur. Si
 * l'enregistrement échoue, on revient au thème précédent et on le dit.
 */
export function ThemePicker({ current }: { current: Theme }) {
  const update = useUpdateProfile();
  const [value, setValue] = useState<Theme>(current);

  async function choose(next: Theme) {
    const previous = value;
    if (next === previous) return;
    setValue(next);
    applyTheme(next);
    const outcome = await update({ theme: next });
    if (!outcome.ok) {
      setValue(previous);
      applyTheme(previous);
      toast({ message: text.failed });
    }
  }

  return (
    <ListSection title={text.label}>
      <ListRow className="px-2 py-2">
        <SegmentedControl
          className="w-full"
          label={text.label}
          options={text.options}
          value={value}
          onValueChange={(next) => void choose(next)}
        />
      </ListRow>
    </ListSection>
  );
}
