import { expectNoAxeViolations, freshAccount, signUp } from "./accounts";
import { expect, test } from "./fixtures";

// Ni trace ni capture : elles enregistreraient le mot de passe saisi (artefacts CI publics).
test.use({ trace: "off", screenshot: "off" });

test("les sous-pages de Séance ramènent à leur parent, onglet Séance signalé", async ({
  page,
  cspViolations,
}, testInfo) => {
  const { email, password } = freshAccount(testInfo, "navigation");
  await signUp(page, email, password);
  const tabs = page.getByRole("navigation", { name: "Navigation principale" });
  const sessionTab = tabs.getByRole("link", { name: "Séance", exact: true });
  const heading = (name: string) => page.getByRole("heading", { level: 1, name, exact: true });

  await sessionTab.click();
  await expect(heading("Séance")).toBeVisible();
  await expect(sessionTab).toHaveAttribute("aria-current", "page");

  // Séance → Programmes → Explorer, puis retour pas à pas.
  await page.getByRole("link", { name: "Mes programmes" }).click();
  await expect(heading("Programmes")).toBeVisible();
  // Sous-page : la section est courante, la page affichée n'est pas celle de l'onglet.
  await expect(sessionTab).toHaveAttribute("aria-current", "true");
  await expectNoAxeViolations(page);
  await page.getByRole("link", { name: "Explorer des programmes prêts à l’emploi" }).click();
  await expect(heading("Explorer")).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByRole("link", { name: "Revenir aux programmes" }).click();
  await expect(heading("Programmes")).toBeVisible();
  await page.getByRole("link", { name: "Revenir à la séance" }).click();
  await expect(heading("Séance")).toBeVisible();

  // Séance → catalogue → fiche, puis retour pas à pas.
  await page.getByRole("link", { name: "Catalogue des exercices" }).click();
  await expect(heading("Exercices")).toBeVisible();
  await expect(sessionTab).toHaveAttribute("aria-current", "true");
  await page.getByRole("searchbox", { name: "Rechercher un exercice" }).fill("barbell bench press");
  await page
    .getByRole("list", { name: "Exercices" })
    .getByRole("link", { name: /^Barbell Bench Press/ })
    .first()
    .click();
  await expect(heading("Barbell Bench Press")).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByRole("link", { name: "Revenir aux exercices" }).click();
  await expect(heading("Exercices")).toBeVisible();
  await page.getByRole("link", { name: "Revenir à la séance" }).click();
  await expect(heading("Séance")).toBeVisible();

  // Séance inconnue : titre de repli, message, et toujours une sortie vers le parent.
  await page.goto("/seance/00000000-0000-4000-8000-000000000000");
  await expect(heading("Séance passée")).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Séance introuvable." })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByRole("link", { name: "Revenir à la séance" }).click();
  await expect(heading("Séance")).toBeVisible();

  // Profil → statistiques → retour.
  const profileTab = tabs.getByRole("link", { name: "Profil", exact: true });
  await profileTab.click();
  await page.getByRole("link", { name: "Mes statistiques" }).click();
  await expect(heading("Mes statistiques")).toBeVisible();
  await expect(profileTab).toHaveAttribute("aria-current", "true");
  await page.getByRole("link", { name: "Revenir au profil" }).click();
  await expect(heading("Profil")).toBeVisible();
  await expect(profileTab).toHaveAttribute("aria-current", "page");

  expect(cspViolations).toEqual([]);
});

test("avec le texte agrandi, l'élément atteint au clavier reste au-dessus des onglets", async ({
  page,
  cspViolations,
}, testInfo) => {
  const { email, password } = freshAccount(testInfo, "navigation-zoom");
  await signUp(page, email, password);
  await page.getByRole("link", { name: "Profil", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profil" })).toBeVisible();

  // Texte agrandi à 200 % (WCAG 1.4.4) : la barre grandit (deux rangées sur mobile), et la
  // hauteur publiée pour le défilement la suit.
  const barHeights = () =>
    page.evaluate(() => {
      const bar = document.querySelector("nav[aria-label='Navigation principale']");
      return {
        bar: Math.round(bar?.getBoundingClientRect().height ?? 0),
        published: Math.round(
          parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tabs-height")),
        ),
      };
    });
  const before = await barHeights();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await expect.poll(async () => (await barHeights()).bar).toBeGreaterThan(before.bar);
  await expect
    .poll(async () => {
      const { bar, published } = await barHeights();
      return published === bar;
    })
    .toBe(true);

  // Tabulation à travers toute la page : chaque élément atteint reste visible au-dessus de la
  // barre (WCAG 2.4.11), jusqu'au premier onglet.
  await page.keyboard.press("Tab");
  for (let step = 0; step < 200; step += 1) {
    const inTabs = await page.evaluate(
      () => document.activeElement?.closest("nav[aria-label='Navigation principale']") != null,
    );
    if (inTabs) break;
    const focused = await page.evaluate(() => {
      const element = document.activeElement;
      const bar = document.querySelector("nav[aria-label='Navigation principale']");
      if (!element || element === document.body || !bar) return null;
      return {
        label: element.textContent.trim().slice(0, 40) || element.tagName,
        bottom: element.getBoundingClientRect().bottom,
        barTop: bar.getBoundingClientRect().top,
      };
    });
    if (focused !== null) {
      expect(focused.bottom, `« ${focused.label} » caché sous les onglets`).toBeLessThanOrEqual(
        focused.barTop,
      );
    }
    await page.keyboard.press("Tab");
  }

  expect(cspViolations).toEqual([]);
});
