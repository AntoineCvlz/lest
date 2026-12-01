import { freshAccount, signUp } from "./accounts";
import { expect, test } from "./fixtures";

// Ni trace ni capture : elles enregistreraient le mot de passe saisi (artefacts CI publics).
test.use({ trace: "off", screenshot: "off" });

test("démarre une séance, ajoute un exercice, saisit une série et la termine", async ({
  page,
  makeAxeBuilder,
  cspViolations,
}, testInfo) => {
  // Compte neuf par projet (mobile, desktop) : une seule séance en cours par compte.
  const { email, password } = freshAccount(testInfo, "seance");
  await signUp(page, email, password);
  await page.getByRole("link", { name: "Séance", exact: true }).click();
  await expect(page).toHaveURL("/seance");
  const tabs = page.getByRole("navigation", { name: "Navigation principale" });
  await expect(tabs.getByRole("link", { name: "Séance", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.getByRole("button", { name: "Démarrer une séance" }).click();
  await expect(page.getByText("Ajoutez un premier exercice pour commencer.")).toBeVisible();
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);

  await page.getByRole("button", { name: "Ajouter un exercice" }).click();
  await page.getByRole("searchbox", { name: "Rechercher un exercice" }).fill("barbell bench press");
  const choice = page.getByRole("button", { name: /^Barbell Bench Press/ }).first();
  await expect(choice).toBeEnabled();
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);
  await choice.click();

  // Carte de l'exercice ajoutée : barre à vide proposée, une série validée d'un appui.
  const card = page.getByRole("region", { name: "Barbell Bench Press" });
  await expect(card.getByRole("textbox", { name: "kg, série 1" })).toHaveValue("20");
  await card.getByRole("textbox", { name: "kg, série 1" }).fill("22,5");
  await card.getByRole("button", { name: "Valider la série 1" }).click();
  await expect(page.getByText(/^Série 1 validée\. Nouveau record/)).toBeVisible();
  await expect(card.getByRole("button", { name: "Série 1 faite : annuler" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // Repos lancé à la validation, en bas d'écran.
  await expect(page.getByRole("timer", { name: "Repos" })).toHaveText(/^[12]:\d\d$/);
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Passer" }).click();
  await expect(page.getByRole("timer")).toBeHidden();

  // Correction d'une série faite : réenregistrée en quittant le champ.
  await card.getByRole("textbox", { name: "Reps, série 1" }).fill("9");
  await card.getByRole("textbox", { name: "Reps, série 1" }).blur();
  await expect(page.getByText("Série 1 modifiée.")).toBeVisible();

  // Bandeau de la séance : une série faite, son volume.
  await expect(page.getByText("Séries", { exact: true }).locator("+ dd")).toHaveText("1");
  await expect(page.getByText("Volume", { exact: true }).locator("+ dd")).toHaveText("202,5 kg");

  // Options de l'exercice : note et repos propres, gardés au rechargement.
  await card.getByRole("button", { name: "Options de Barbell Bench Press" }).click();
  const note = card.getByRole("textbox", { name: "Note de l’exercice" });
  await note.fill("Banc cran 3");
  // Enregistrée en quittant le champ, comme les séries.
  await note.blur();
  await expect(page.getByText("Note enregistrée.")).toBeVisible();
  await card.getByRole("combobox", { name: "Repos après chaque série" }).selectOption("60");
  await expect(page.getByText("Repos de Barbell Bench Press : 1 min.")).toBeVisible();
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);

  // Rechargement : la séance en cours est reprise, série faite comprise.
  await page.reload();
  await expect(card.getByRole("button", { name: "Série 1 faite : annuler" })).toBeVisible();
  await expect(card.getByRole("textbox", { name: "Reps, série 1" })).toHaveValue("9");
  await expect(card.getByText("Banc cran 3")).toBeVisible();

  await page.getByRole("button", { name: "Terminer la séance" }).click();
  // Fin de séance : nom donné, bilan affiché, puis repris dans l'historique.
  await page.getByRole("textbox", { name: "Nom de la séance" }).fill("Push lourd");
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Enregistrer la séance" }).click();
  await expect(page.getByText("Séance terminée et enregistrée.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Push lourd" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Démarrer une séance" })).toBeVisible();

  // La séance terminée rejoint l'historique, et son détail se lit.
  const history = page.getByRole("list", { name: "Séances passées" });
  await expect(history.getByRole("link")).toHaveCount(1);
  await expect(history).toContainText("Push lourd");
  await expect(history).toContainText("1 exercice, 1 série, 202,5 kg");
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);
  await history.getByRole("link").click();
  await expect(page.getByRole("region", { name: "Barbell Bench Press" })).toContainText(
    "Série 1 : 22,5 kg × 9",
  );

  // Enregistrée comme routine dans un nouveau dossier, puis copiée : séries faites proposées.
  await page.getByRole("button", { name: "Enregistrer comme routine" }).click();
  await page.getByRole("button", { name: "Enregistrer la routine" }).click();
  await expect(
    page.getByText("Routine « Push lourd » enregistrée dans « Mes routines »."),
  ).toBeVisible();
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Copier la séance" }).click();
  await expect(page).toHaveURL("/seance");
  const copied = page.getByRole("region", { name: "Barbell Bench Press" });
  await expect(copied.getByRole("textbox", { name: "Reps, série 1" })).toHaveValue("9");
  await expect(copied.getByRole("textbox", { name: "kg, série 1" })).toHaveValue("22,5");
  expect(cspViolations).toEqual([]);
});
