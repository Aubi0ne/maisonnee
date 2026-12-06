// Canaries du contrôle axe (ADR 0014) : des pages volontairement fautives prouvent que chaque
// règle mord encore. Un contrôle qui ne rejette plus ces pages laisserait passer les mêmes défauts
// sur les écrans réels.
import { expect, test } from "@playwright/test";
import { assertNoA11yViolations } from "./a11y";

const PAGE = (title: string, body: string, head = "") =>
  `<!doctype html><html lang="fr"><head><title>${title}</title>${head}</head><body><main>${body}</main></body></html>`;

test("le contrôle rejette un bouton sans nom accessible", async ({ page }) => {
  await page.setContent(PAGE("Page inaccessible", "<h1>Réglages</h1><button></button>"));

  await expect(assertNoA11yViolations(page)).rejects.toThrow(/button-name[\s\S]*cible : button/);
});

test("le contrôle rejette un zoom bloqué", async ({ page }) => {
  await page.setContent(
    PAGE(
      "Zoom bloqué",
      "<h1>Texte</h1><p>Le zoom est interdit par la balise viewport.</p>",
      '<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">',
    ),
  );

  await expect(assertNoA11yViolations(page)).rejects.toThrow(/meta-viewport[\s\S]*cible : meta/);
});

test("le contrôle rejette deux cibles tactiles de 10 px collées", async ({ page }) => {
  await page.setContent(
    PAGE(
      "Cibles tactiles",
      [
        "<h1>Deux boutons collés</h1>",
        '<button aria-label="Un" style="width:10px;height:10px;padding:0;border:0"></button>',
        '<button aria-label="Deux" style="width:10px;height:10px;padding:0;border:0"></button>',
      ].join(""),
    ),
  );

  await expect(assertNoA11yViolations(page)).rejects.toThrow(/target-size[\s\S]*cible : button/);
});
