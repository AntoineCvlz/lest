import { onlineManager } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { server } from "@/shared/test/msw-server";
import { renderWithQuery } from "@/shared/test/render";

import { NAME_MISSING, TOO_MANY } from "./custom-exercise-form";
import { CATALOG_UNAVAILABLE, ExerciseLibrary, NO_MATCH, NO_SEEN_MATCH } from "./exercise-library";

const LIST_URL = "*/api/v1/exercises/";
const FILTERS_URL = "*/api/v1/exercise-filters/";
const CUSTOM_URL = "*/api/v1/custom-exercises/";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function exercise(id: string, name: string, overrides: object = {}) {
  return {
    id,
    name,
    name_language: "fr",
    category: "chest",
    muscles: [{ id: 4, name: "Pectoralis major" }],
    equipment: [{ id: 1, name: "Barre" }],
    image: null,
    ...overrides,
  };
}

const bench = exercise("8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a01", "Développé couché");
const squat = exercise("8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a02", "Squat", {
  category: "legs",
  muscles: [],
  equipment: [],
});
const englishOnly = exercise("8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a03", "Cable crossover", {
  name_language: "en",
});

/** Requêtes reçues par l'API simulée : paramètres de chaque recherche. */
function catalog(
  pages: Record<string, { items: object[]; next_cursor: string | null }>,
  custom: object[] = [],
) {
  const seen: URLSearchParams[] = [];
  server.use(
    http.get(CUSTOM_URL, () => HttpResponse.json({ items: custom })),
    http.get(LIST_URL, ({ request }) => {
      const params = new URL(request.url).searchParams;
      seen.push(params);
      const page = pages[params.get("cursor") ?? ""] ?? { items: [], next_cursor: null };
      return HttpResponse.json(page);
    }),
    http.get(FILTERS_URL, () =>
      HttpResponse.json({
        categories: ["chest", "legs"],
        muscles: [{ id: 4, name: "Pectoralis major" }],
        equipment: [{ id: 1, name: "Barre" }],
      }),
    ),
  );
  return seen;
}

describe("ExerciseLibrary", () => {
  it("liste les exercices avec leur catégorie, muscles et équipement", async () => {
    const seen = catalog({ "": { items: [bench, englishOnly], next_cursor: null } });
    renderWithQuery(<ExerciseLibrary />);

    const items = within(await screen.findByRole("list", { name: "Exercices" })).getAllByRole(
      "listitem",
    );

    expect(items[0]).toHaveTextContent("Développé couché");
    expect(items[0]).toHaveTextContent("Pectoraux, Pectoralis major, Barre");
    expect(screen.getByRole("status")).toHaveTextContent("2 exercices affichés.");
    // Filtres vides : absents de la requête (et non « null »).
    expect([...(seen[0]?.keys() ?? [])].sort()).toEqual(["limit", "q"]);
    // Nom anglais affiché tel quel, mais prononcé en anglais par les lecteurs d'écran.
    expect(screen.getByText("Cable crossover")).toHaveAttribute("lang", "en");
  });

  it("cherche après une pause de frappe et combine les filtres", async () => {
    const seen = catalog({ "": { items: [bench], next_cursor: null } });
    const user = userEvent.setup();
    renderWithQuery(<ExerciseLibrary />);
    await screen.findByRole("list", { name: "Exercices" });

    await user.type(screen.getByRole("searchbox", { name: "Rechercher un exercice" }), "couche");
    await user.click(screen.getByText("Filtres"));
    await user.selectOptions(screen.getByRole("combobox", { name: "Catégorie" }), "Pectoraux");
    await waitFor(() => {
      expect(screen.getByRole("combobox", { name: "Muscle" })).toBeEnabled();
    });
    await user.selectOptions(screen.getByRole("combobox", { name: "Muscle" }), "Pectoralis major");
    await user.selectOptions(screen.getByRole("combobox", { name: "Équipement" }), "Barre");
    expect(screen.getByText("Filtres (3 actifs)")).toBeInTheDocument();

    await waitFor(() => {
      const last = seen.at(-1);
      expect(last?.get("q")).toBe("couche");
      expect(last?.get("category")).toBe("chest");
      expect(last?.get("muscle")).toBe("4");
      expect(last?.get("equipment")).toBe("1");
    });
    // Une requête par pause de frappe, pas une par lettre.
    expect(seen.filter((params) => params.get("q") === "c")).toHaveLength(0);
  });

  it("affiche la page suivante à la demande", async () => {
    catalog({
      "": { items: [bench], next_cursor: "page-2" },
      "page-2": { items: [squat], next_cursor: null },
    });
    const user = userEvent.setup();
    renderWithQuery(<ExerciseLibrary />);

    await screen.findByText("1 exercice affiché, d’autres suivent.");
    await user.click(screen.getByRole("button", { name: "Afficher plus d’exercices" }));

    expect(await screen.findByText("Squat")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 exercices affichés.");
    expect(screen.queryByRole("button", { name: "Afficher plus d’exercices" })).toBeNull();
  });

  it("propose d'effacer les filtres quand rien ne correspond", async () => {
    const seen = catalog({ "": { items: [], next_cursor: null } });
    const user = userEvent.setup();
    renderWithQuery(<ExerciseLibrary />);
    await user.click(screen.getByText("Filtres"));
    await user.selectOptions(screen.getByRole("combobox", { name: "Catégorie" }), "Mollets");

    expect(await screen.findByText(NO_MATCH)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Effacer la recherche et les filtres" }));

    expect(screen.getByRole("combobox", { name: "Catégorie" })).toHaveValue("");
    expect(seen.at(-1)?.get("category")).toBe("calves");
    // Retour à la recherche initiale : servie par le cache, bouton retiré.
    expect(screen.queryByRole("button", { name: /Effacer/ })).toBeNull();
  });

  it("annonce une panne et permet de réessayer", async () => {
    let calls = 0;
    server.use(
      http.get(LIST_URL, () => {
        calls += 1;
        return calls === 1
          ? new HttpResponse(null, { status: 503 })
          : HttpResponse.json({ items: [squat], next_cursor: null });
      }),
      http.get(FILTERS_URL, () => new HttpResponse(null, { status: 503 })),
    );
    const user = userEvent.setup();
    renderWithQuery(<ExerciseLibrary />);

    expect(await screen.findByText(CATALOG_UNAVAILABLE)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(CATALOG_UNAVAILABLE);
    expect(screen.getByRole("combobox", { name: "Muscle" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Réessayer" }));

    expect(await screen.findByText("Squat")).toBeInTheDocument();
  });

  it("hors ligne, cherche parmi les exercices déjà consultés et permet de les choisir", async () => {
    catalog({ "": { items: [bench, squat], next_cursor: null } });
    const onSelect = vi.fn();
    const user = userEvent.setup();
    renderWithQuery(<ExerciseLibrary onSelect={onSelect} />);
    await screen.findByText("Squat");

    onlineManager.setOnline(false);
    try {
      const field = screen.getByRole("searchbox", { name: "Rechercher un exercice" });
      await user.type(field, "developpe");

      expect(
        await screen.findByText("Hors ligne : 1 exercice déjà consulté sur cet appareil."),
      ).toBeVisible();
      expect(screen.queryByText(CATALOG_UNAVAILABLE)).toBeNull();
      await user.click(screen.getByRole("button", { name: /Développé couché/ }));
      expect(onSelect).toHaveBeenCalledWith(bench);

      await user.clear(field);
      await user.type(field, "rowing");
      expect(await screen.findByText(NO_SEEN_MATCH)).toBeVisible();
    } finally {
      onlineManager.setOnline(true);
    }
  });

  describe("exercices perso", () => {
    const sled = exercise("8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a04", "Poussée de traîneau", {
      category: "legs",
      muscles: [],
      equipment: [],
      is_active: true,
    });
    const archived = exercise("8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a05", "Pompes lestées", {
      is_active: false,
    });

    /** PUT reçus par l'API simulée ; l'exercice créé rejoint la liste perso. */
    function creations(custom: object[] = []) {
      const bodies: { id: string; body: Record<string, unknown> }[] = [];
      server.use(
        http.get(CUSTOM_URL, () => HttpResponse.json({ items: custom })),
        http.put(`${CUSTOM_URL}:id/`, async ({ request, params }) => {
          const body = (await request.json()) as Record<string, unknown>;
          bodies.push({ id: String(params.id), body });
          const created = exercise(String(params.id), String(body.name), {
            category: body.category,
            muscles: [],
            equipment: [],
            is_active: true,
          });
          custom.push(created);
          return HttpResponse.json(created, { status: 201 });
        }),
      );
      return bodies;
    }

    it("montre ses exercices actifs qui correspondent, à part du catalogue", async () => {
      catalog({ "": { items: [bench], next_cursor: null } }, [sled, archived]);
      const user = userEvent.setup();
      renderWithQuery(<ExerciseLibrary />);

      const mine = await screen.findByRole("list", { name: "Mes exercices" });
      expect(within(mine).getAllByRole("listitem")).toHaveLength(1);
      expect(mine).toHaveTextContent("Poussée de traîneau");
      expect(screen.queryByText("Pompes lestées")).not.toBeInTheDocument();
      expect(within(mine).getByRole("link", { name: /Poussée de traîneau/ })).toHaveAttribute(
        "href",
        `/exercices/${sled.id}`,
      );

      await user.type(screen.getByRole("searchbox", { name: "Rechercher un exercice" }), "squat");
      await waitFor(() => {
        expect(screen.queryByRole("list", { name: "Mes exercices" })).not.toBeInTheDocument();
      });
    });

    it("crée un exercice depuis une recherche vide, puis le montre et y place le focus", async () => {
      catalog({ "": { items: [], next_cursor: null } });
      const bodies = creations();
      const user = userEvent.setup();
      renderWithQuery(<ExerciseLibrary />);

      await user.type(
        screen.getByRole("searchbox", { name: "Rechercher un exercice" }),
        "Poussée de traîneau",
      );
      expect(await screen.findByText(NO_MATCH)).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Créer un exercice" }));

      const form = screen.getByRole("form", { name: "Nouvel exercice" });
      expect(within(form).getByRole("textbox", { name: "Nom" })).toHaveValue("Poussée de traîneau");
      expect(within(form).getByRole("textbox", { name: "Nom" })).toHaveFocus();
      await user.selectOptions(
        within(form).getByRole("combobox", { name: /^À noter à chaque série/ }),
        "weight_distance",
      );
      await user.selectOptions(within(form).getByRole("combobox", { name: "Catégorie" }), "legs");
      await user.selectOptions(within(form).getByRole("combobox", { name: "Équipement" }), "1");
      await user.click(within(form).getByRole("button", { name: "Créer l’exercice" }));

      expect(await screen.findByRole("heading", { name: "Mes exercices" })).toHaveFocus();
      expect(bodies).toEqual([
        {
          id: expect.stringMatching(UUID_V4) as string,
          body: {
            name: "Poussée de traîneau",
            kind: "weight_distance",
            category: "legs",
            muscle_ids: [],
            equipment_ids: [1],
            is_active: true,
          },
        },
      ]);
      expect(screen.getByRole("status")).toHaveTextContent(
        "Exercice « Poussée de traîneau » créé.",
      );
      expect(screen.getByRole("list", { name: "Mes exercices" })).toHaveTextContent(
        "Poussée de traîneau",
      );
    });

    it("en choix d'exercice, choisit directement celui qu'on vient de créer", async () => {
      catalog({ "": { items: [bench], next_cursor: null } });
      creations();
      const onSelect = vi.fn();
      const user = userEvent.setup();
      renderWithQuery(<ExerciseLibrary onSelect={onSelect} />);

      await user.click(screen.getByRole("button", { name: "Créer un exercice" }));
      await user.type(screen.getByRole("textbox", { name: "Nom" }), "Gainage lesté");
      await user.keyboard("{Enter}");

      await waitFor(() => {
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ name: "Gainage lesté" }));
      });
    });

    it("exige un nom, annule en rendant le focus et annonce le plafond", async () => {
      catalog({ "": { items: [bench], next_cursor: null } });
      server.use(
        http.put(`${CUSTOM_URL}:id/`, () =>
          HttpResponse.json(
            { errors: [{ loc: ["exercise_id"], type: "too_many" }] },
            { status: 422 },
          ),
        ),
      );
      const user = userEvent.setup();
      renderWithQuery(<ExerciseLibrary />);

      await user.click(screen.getByRole("button", { name: "Créer un exercice" }));
      await user.click(screen.getByRole("button", { name: "Créer l’exercice" }));
      const name = screen.getByRole("textbox", { name: "Nom" });
      expect(name).toHaveFocus();
      expect(name).toHaveAccessibleDescription(NAME_MISSING);

      await user.type(name, "Gainage");
      await user.click(screen.getByRole("button", { name: "Créer l’exercice" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(TOO_MANY);

      await user.click(screen.getByRole("button", { name: "Annuler" }));
      expect(screen.getByRole("button", { name: "Créer un exercice" })).toHaveFocus();
    });
  });
});
