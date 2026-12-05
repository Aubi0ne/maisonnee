// Registre des écrans capturés par `bun run shots` (revue de design, docs/agents/design-review.md).
// Un ticket UI n'a qu'à ajouter ses entrées ici : chaque écran est capturé en clair et en sombre
// dans `$SHOTS_DIR/<nom>-light.png` et `$SHOTS_DIR/<nom>-dark.png`.
import { expect, type Locator, type Page } from "@playwright/test";
import type { Instance } from "../scripts/seed";
import { fr } from "../src/web/lib/i18n/fr";

/** Session injectée avant la capture : `none` (non connecté) ou le cookie `__Host-session` d'Alex,
 * membre du seed de l'instance `demo`, sans passer par WebAuthn. */
export type ScreenAuth = "none" | "alex";

/** Ce que le seed de l'instance a produit pour les écrans dont l'adresse en dépend. */
export type ScreenContext = {
  /** Jeton en clair de l'invitation « Pour Camille » (fragment de `/rejoindre`). */
  invitationToken?: string | undefined;
  /** Jeton en clair du lien de récupération de Sam (fragment de `/recuperation`). */
  recoveryToken?: string | undefined;
};

export type Screen = {
  /** Nom de fichier : `<name>-<thème>.png` (unique). */
  name: string;
  /** Chemin de l'écran dans la PWA ; une fonction quand il porte un jeton issu du seed. */
  path: string | ((context: ScreenContext) => string);
  /** Base servie : `demo` (seedée) ou `empty` (seulement migrée). */
  instance: Instance;
  auth: ScreenAuth;
  /** Capture de toute la hauteur de la page (sinon : la fenêtre iPhone 15). */
  fullPage?: boolean;
  /** Exécutée après le chargement et avant la capture (attente, clic, ouverture de sheet…). */
  prepare?: (page: Page) => Promise<void>;
};

/** Attend le grand titre (h1) de l'écran. */
const title = (name: string) => (page: Page) =>
  page.getByRole("heading", { level: 1, name }).waitFor();

/** Attend que l'élément soit posé : même position et opacité pleine sur plusieurs images. */
const settle = (target: Locator) =>
  target.evaluate(
    (node) =>
      new Promise<void>((resolve) => {
        let last = "";
        let stableFrames = 0;
        const tick = () => {
          const box = node.getBoundingClientRect();
          let opacity = 1;
          for (let current: Element | null = node; current; current = current.parentElement) {
            opacity *= Number(getComputedStyle(current).opacity);
          }
          const key = `${box.x},${box.y},${box.width},${box.height},${opacity}`;
          stableFrames = key === last && opacity === 1 ? stableFrames + 1 : 0;
          last = key;
          if (stableFrames >= 5) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );

/**
 * Clique sur le bouton d'ouverture, puis attend que l'élément ouvert soit posé : même position et
 * opacité pleine sur plusieurs images consécutives (fin du ressort d'entrée).
 */
const openAndSettle =
  (button: string, opened: (page: Page) => Locator, pageTitle: string = fr.catalogue.title) =>
  async (page: Page) => {
    await title(pageTitle)(page);
    await page.getByRole("button", { name: button }).click();
    await settle(opened(page));
  };

/** Le profil d'Alex, ouvert par `?profil` (la sheet de l'avatar), posé. */
const profileSheet = (page: Page) => page.getByRole("dialog", { name: fr.profile.title });

export const screens: readonly Screen[] = [
  {
    name: "bienvenue",
    path: "/bienvenue",
    instance: "demo",
    auth: "none",
    prepare: async (page) => {
      await title(fr.welcome.title)(page);
      await page.getByRole("link", { name: fr.welcome.signIn }).waitFor();
    },
  },
  {
    name: "creer-foyer",
    path: "/creer-foyer",
    instance: "empty",
    auth: "none",
    fullPage: true,
    prepare: title(fr.createHousehold.title),
  },
  {
    name: "connexion",
    path: "/connexion",
    instance: "demo",
    auth: "none",
    prepare: title(fr.login.title),
  },
  // Variante iOS : l'iPhone 15 de Playwright porte le user-agent de Safari.
  {
    name: "installer",
    path: "/installer",
    instance: "demo",
    auth: "alex",
    prepare: title(fr.install.title),
  },
  {
    name: "aujourd-hui",
    path: "/",
    instance: "demo",
    auth: "alex",
    fullPage: true,
    prepare: async (page) => {
      await title(fr.today.title)(page);
      await page.getByText("Lancer le Roomba").waitFor();
      await page.getByText("Lessive", { exact: true }).waitFor();
      await page.getByRole("img", { name: fr.stepRing.label(1, 3) }).waitFor();
    },
  },
  {
    name: "aujourd-hui-foyer",
    path: "/",
    instance: "demo",
    auth: "alex",
    fullPage: true,
    prepare: async (page) => {
      await title(fr.today.title)(page);
      const household = page.getByRole("radio", { name: fr.tabs.household });
      await household.click();
      await page.getByText("Réparer le vélo").waitFor();
      await settle(household.locator("[aria-hidden='true']"));
    },
  },
  {
    name: "tache-nouvelle",
    path: "/",
    instance: "demo",
    auth: "alex",
    prepare: openAndSettle(
      fr.tasks.newTask,
      (page) => page.getByRole("dialog", { name: fr.taskForm.createTitle }),
      fr.today.title,
    ),
  },
  {
    name: "taches",
    path: "/taches",
    instance: "demo",
    auth: "alex",
    fullPage: true,
    prepare: async (page) => {
      await title(fr.tasks.title)(page);
      await page.getByRole("button", { name: fr.taskList.open("Réparer le vélo") }).waitFor();
    },
  },
  {
    name: "fiche-tache-etapes",
    path: "/taches",
    instance: "demo",
    auth: "alex",
    prepare: async (page) => {
      await openAndSettle(
        fr.taskList.open("Lessive"),
        (current) => current.getByRole("dialog", { name: fr.taskSheet.title }),
        fr.tasks.title,
      )(page);
      const sheet = page.getByRole("dialog", { name: fr.taskSheet.title });
      const steps = sheet.getByRole("region", {
        name: `${fr.taskSheet.steps} · ${fr.taskSheet.stepCount(1, 3)}`,
      });
      await steps.getByText("Étendre", { exact: true }).waitFor();
      await steps.getByText("en retard depuis 2 h ⏰").waitFor();
    },
  },
  {
    name: "fiche-tache",
    path: "/taches",
    instance: "demo",
    auth: "alex",
    prepare: async (page) => {
      await openAndSettle(
        fr.taskList.open("Lancer le Roomba"),
        (current) => current.getByRole("dialog", { name: fr.taskSheet.title }),
        fr.tasks.title,
      )(page);
      await page
        .getByRole("dialog", { name: fr.taskSheet.title })
        .getByText(fr.taskSheet.validatedBy("Alex"))
        .waitFor();
    },
  },
  {
    name: "agenda",
    path: "/agenda",
    instance: "demo",
    auth: "alex",
    prepare: title(fr.agenda.title),
  },
  {
    name: "foyer",
    path: "/foyer",
    instance: "demo",
    auth: "alex",
    prepare: async (page) => {
      await title(fr.household.title)(page);
      await page.getByRole("button", { name: fr.household.invite }).waitFor();
      await page.getByText("Sam", { exact: true }).waitFor();
      await page.getByText("Camille", { exact: true }).waitFor();
    },
  },
  {
    name: "foyer-reglages",
    path: "/foyer?reglages",
    instance: "demo",
    auth: "alex",
    prepare: async (page) => {
      const sheet = page.getByRole("dialog", { name: fr.household.settings.sheetTitle });
      await sheet.getByText(fr.household.settings.quietHours.title, { exact: true }).waitFor();
      await sheet.getByRole("button", { name: fr.household.settings.save }).waitFor();
      await settle(sheet);
    },
  },
  {
    name: "invitation-sheet",
    path: "/foyer",
    instance: "demo",
    auth: "alex",
    prepare: async (page) => {
      await openAndSettle(
        fr.household.invite,
        (current) => current.getByRole("dialog", { name: fr.invitation.sheetTitle }),
        fr.household.title,
      )(page);
      await page.getByRole("button", { name: fr.invitation.create }).click();
      await page.getByLabel(fr.invitation.linkLabel).waitFor();
      await settle(page.getByRole("dialog", { name: fr.invitation.sheetTitle }));
    },
  },
  {
    name: "rejoindre",
    path: ({ invitationToken }) => `/rejoindre#${invitationToken ?? ""}`,
    instance: "demo",
    auth: "none",
    prepare: async (page) => {
      await title(fr.join.title)(page);
      await expect(page.getByLabel(fr.join.name.label)).toHaveValue("Camille");
    },
  },
  {
    name: "membre-sheet",
    path: "/foyer",
    instance: "demo",
    auth: "alex",
    prepare: async (page) => {
      await openAndSettle(
        fr.household.openMember("Sam"),
        (current) => current.getByRole("dialog", { name: fr.member.sheetTitle }),
        fr.household.title,
      )(page);
      await page
        .getByRole("dialog", { name: fr.member.sheetTitle })
        .getByRole("button", { name: fr.recoveryLink.create })
        .waitFor();
    },
  },
  {
    name: "recuperation",
    path: ({ recoveryToken }) => `/recuperation#${recoveryToken ?? ""}`,
    instance: "demo",
    auth: "none",
    prepare: title(fr.recovery.hello("Sam")),
  },
  {
    name: "catalogue",
    path: "/_catalogue",
    instance: "demo",
    auth: "alex",
    fullPage: true,
    prepare: title(fr.catalogue.title),
  },
  {
    name: "catalogue-sheet",
    path: "/_catalogue",
    instance: "demo",
    auth: "alex",
    prepare: openAndSettle(fr.catalogue.sheet.openMedium, (page) =>
      page.getByRole("dialog", { name: fr.catalogue.sheet.title }),
    ),
  },
  {
    name: "catalogue-toast",
    path: "/_catalogue",
    instance: "demo",
    auth: "alex",
    prepare: openAndSettle(fr.catalogue.toast.validate, (page) =>
      page
        .getByRole("status", { name: fr.toast.region })
        .getByRole("button", { name: fr.common.undo }),
    ),
  },
  {
    name: "profil",
    path: "/?profil",
    instance: "demo",
    auth: "alex",
    prepare: async (page) => {
      await expect(profileSheet(page).getByText(fr.profile.passkeys.title)).toBeAttached();
      await settle(profileSheet(page));
    },
  },
  {
    name: "profil-teinte",
    path: "/?profil",
    instance: "demo",
    auth: "alex",
    prepare: async (page) => {
      await settle(profileSheet(page));
      const toggle = profileSheet(page).getByRole("button", { name: /^Teinte : / });
      await toggle.click();
      await profileSheet(page)
        .getByRole("radiogroup", { name: fr.profile.tint.choicesLabel })
        .waitFor();
      // Le chevron pivote : on attend la fin de sa rotation.
      await settle(toggle.locator("svg"));
    },
  },
];
