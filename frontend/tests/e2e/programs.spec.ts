import { freshAccount, signUp } from "./accounts";
import { expect, test } from "./fixtures";

// Ni trace ni capture : elles enregistreraient le mot de passe saisi (artefacts CI publics).
test.use({ trace: "off", screenshot: "off" });

test("crée un programme, une séance type et règle la cible d'un exercice", async ({
  page,
  makeAxeBuilder,
  cspViolations,
}, testInfo) => {
  const { email, password } = freshAccount(testInfo, "programme");
  await signUp(page, email, password);
  await page.getByRole("link", { name: "Séance", exact: true }).first().click();
  await page.getByRole("link", { name: "Mes programmes" }).click();
  await expect(page).toHaveURL("/seance/programmes");
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);

  await page.getByRole("textbox", { name: "Nom du nouveau programme" }).fill("PPL");
  await page.getByRole("button", { name: "Créer le programme" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "PPL" })).toBeVisible();

  const newDay = page.getByRole("region", { name: "Nouvelle séance type" });
  await newDay.getByRole("textbox", { name: "Nom de la séance type" }).fill("Poussée");
  await newDay.getByRole("button", { name: "Ajouter la séance type" }).click();
  const day = page.getByRole("region", { name: "Poussée" });
  await expect(day).toBeVisible();

  await day.getByRole("button", { name: "Ajouter un exercice" }).click();
  await page.getByRole("searchbox", { name: "Rechercher un exercice" }).fill("barbell bench press");
  const choice = page.getByRole("button", { name: /^Barbell Bench Press/ }).first();
  await expect(choice).toBeEnabled();
  await choice.click();
  const planned = day.getByRole("list", { name: "Poussée" });
  await expect(planned.getByRole("listitem")).toContainText("3 séries");

  // Séries prévues une par une : 8 répétitions, puis une quatrième qui reprend la dernière.
  await day.getByRole("button", { name: "Modifier les séries de Barbell Bench Press" }).click();
  const sets = day.getByRole("table", { name: "Séries prévues : Barbell Bench Press" });
  for (const number of [1, 2, 3]) {
    const reps = sets.getByRole("textbox", { name: `Reps, série ${String(number)}` });
    await reps.fill("8");
    await reps.blur();
  }
  await day.getByRole("button", { name: "Ajouter une série" }).click();
  await expect(day.getByText("Série 4 ajoutée.")).toBeVisible();
  await expect(sets.getByRole("textbox", { name: "Reps, série 4" })).toHaveValue("8");
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);
  await day.getByRole("button", { name: "Fermer" }).click();
  await expect(planned.getByRole("listitem")).toContainText("4 séries");

  await page.getByRole("link", { name: "Revenir aux programmes" }).click();
  await expect(page.getByRole("list", { name: "Mes programmes" })).toContainText(
    "1 séance type, 1 exercice",
  );

  // Séance démarrée depuis la séance type : ses 4 séries prévues de 8, prêtes à cocher.
  await page.getByRole("link", { name: "Revenir à la séance" }).click();
  await page.getByRole("button", { name: "Démarrer Poussée (PPL)" }).click();
  const card = page.getByRole("region", { name: "Barbell Bench Press" });
  await expect(card.getByRole("button", { name: "Valider la série 4" })).toBeVisible();
  await expect(card.getByRole("textbox", { name: "Reps, série 1" })).toHaveValue("8");

  // Une série faite à 6 reps, séance terminée : la routine reprend les séries faites.
  await card.getByRole("textbox", { name: "Reps, série 1" }).fill("6");
  await card.getByRole("button", { name: "Valider la série 1" }).click();
  await expect(card.getByRole("button", { name: "Série 1 faite : annuler" })).toBeVisible();
  await page.getByRole("button", { name: "Terminer la séance" }).click();
  await page.getByRole("button", { name: "Enregistrer la séance" }).click();
  await expect(page.getByRole("heading", { name: "Routine « Poussée »" })).toBeVisible();
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Mettre à jour la routine" }).click();
  await expect(page.getByText("Routine mise à jour avec cette séance.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Routine « Poussée »" })).toBeFocused();
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);

  // Explorer : un programme prêt à l'emploi rejoint les dossiers.
  await page.goto("/seance/programmes/explorer");
  const force = page.getByRole("article", { name: "Force 5x5" });
  await force.getByRole("button", { name: "Ajouter à mes programmes" }).click();
  await expect(force.getByText("« Force 5x5 » ajouté à vos programmes.")).toBeVisible();
  expect((await makeAxeBuilder().analyze()).violations).toEqual([]);
  await force.getByRole("link", { name: "Ouvrir « Force 5x5 »" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Force 5x5" })).toBeVisible();
  expect(cspViolations).toEqual([]);
});
