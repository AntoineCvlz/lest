import { freshAccount, signUp } from "./accounts";
import { expect, test } from "./fixtures";

// Ni trace ni capture : elles enregistreraient le mot de passe saisi (artefacts CI publics).
test.use({ trace: "off", screenshot: "off" });

test("crée un exercice perso introuvable dans le catalogue, puis le note en séance", async ({
  page,
  makeAxeBuilder,
  cspViolations,
}, testInfo) => {
  const { email, password } = freshAccount(testInfo, "exercice-perso");
  await signUp(page, email, password);
  await page.goto("/exercices");

  const search = page.getByRole("searchbox", { name: "Rechercher un exercice" });
  await search.fill("Poussée de traîneau");
  await expect(page.getByText(/^Aucun exercice ne correspond/)).toBeVisible();
  await page.getByRole("button", { name: "Créer un exercice" }).click();

  const form = page.getByRole("form", { name: "Nouvel exercice" });
  await expect(form.getByRole("textbox", { name: "Nom" })).toHaveValue("Poussée de traîneau");
  await form
    .getByRole("combobox", { name: /^À noter à chaque série/ })
    .selectOption("weight_distance");
  await form.getByRole("combobox", { name: "Catégorie" }).selectOption("legs");
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);
  await form.getByRole("button", { name: "Créer l’exercice" }).click();

  await expect(page.getByRole("heading", { name: "Mes exercices" })).toBeFocused();
  await expect(page.getByText("Exercice « Poussée de traîneau » créé.")).toBeVisible();
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);

  // En séance : proposé à part du catalogue, noté en charge et en mètres.
  await page.goto("/seance");
  await page.getByRole("button", { name: "Démarrer une séance" }).click();
  await page.getByRole("button", { name: "Ajouter un exercice" }).click();
  await page
    .getByRole("list", { name: "Mes exercices" })
    .getByRole("button", { name: /^Poussée de traîneau/ })
    .click();
  const card = page.getByRole("region", { name: "Poussée de traîneau" });
  await expect(card.getByRole("textbox", { name: "m, série 1" })).toBeVisible();
  await expect(card.getByRole("textbox", { name: "kg, série 1" })).toBeVisible();

  // Sa fiche : il a servi, donc la suppression est refusée et l'archivage proposé.
  await page.goto("/exercices");
  await page
    .getByRole("list", { name: "Mes exercices" })
    .getByRole("link", { name: /^Poussée de traîneau/ })
    .click();
  await page.getByRole("button", { name: "Supprimer" }).click();
  await page.getByRole("button", { name: "Supprimer définitivement" }).click();
  await expect(page.getByRole("alert")).toContainText("archivez-le plutôt");
  await page.getByRole("button", { name: "Archiver" }).click();
  await expect(page.getByText(/^Exercice archivé/)).toBeVisible();
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);
  expect(cspViolations).toEqual([]);
});
