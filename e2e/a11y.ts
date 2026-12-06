import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";

// WCAG 2.1 niveaux A et AA, plus `wcag22aa` : seule la SC 2.5.8 (cibles tactiles, 24 px) y est
// ajoutée. `meta-viewport` (SC 1.4.4) est aussi une règle `wcag2aa`, mais son impact `moderate`
// passerait sous le filtre serious/critical : on la bloque toujours par son identifiant.
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const BLOCKING_IMPACTS = new Set(["serious", "critical"]);

/** Les violations bloquantes d'une page : impact serious/critical, et toujours `meta-viewport`. */
function isBlocking(violation: { id: string; impact?: string | null }): boolean {
  return (
    violation.id === "meta-viewport" ||
    (violation.impact !== undefined &&
      violation.impact !== null &&
      BLOCKING_IMPACTS.has(violation.impact))
  );
}

/**
 * Échoue si la page rendue viole les règles axe WCAG 2.1 A/AA + SC 2.5.8, sur les violations
 * `serious`/`critical` ou sur le zoom bloqué (`meta-viewport`). Le message nomme chaque règle et sa
 * cible pour que la correction soit évidente.
 */
export async function assertNoA11yViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blocking = violations.filter(isBlocking);
  if (blocking.length === 0) return;
  const details = blocking.map((violation) =>
    [
      `- ${violation.id} (${violation.impact ?? "inconnu"}) : ${violation.help}`,
      ...violation.nodes.map((node) => `  cible : ${node.target.join(" ")}`),
    ].join("\n"),
  );
  throw new Error(
    `${blocking.length} violation(s) d'accessibilité bloquante(s) (WCAG 2.1 A/AA + SC 2.5.8) :\n${details.join("\n")}`,
  );
}
