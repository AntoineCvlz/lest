import { onlineManager } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { server } from "@/shared/test/msw-server";
import { renderWithQuery } from "@/shared/test/render";

import { copiedExerciseId } from "./pending-workouts";
import { ADD_REFUSED } from "./use-workout";
import { FINISHED, FINISHED_OFFLINE, WORKOUT_UNAVAILABLE, WorkoutSession } from "./workout-session";

const WORKOUT_ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const STARTED = "2026-10-30T17:05:00Z";
const BENCH = "8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a01";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ACCOUNT = "9b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const DAY_ID = "4b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const PLANNED_ID = "6b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const SQUAT = "8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a02";
const squatNames = { exercise_name: "Squat", exercise_category: "legs" };

interface Workout {
  id: string;
  started_at: string;
  ended_at: string | null;
  program_day_id?: string | null;
}

const ongoing: Workout = { id: WORKOUT_ID, started_at: STARTED, ended_at: null };

const benchItem = {
  id: "2b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed",
  workout_id: WORKOUT_ID,
  exercise_id: BENCH,
  position: 0,
  exercise_name: "Développé couché",
  exercise_name_language: "fr",
  exercise_category: "chest",
  exercise_kind: "weight_reps",
  exercise_image: null,
  rest_seconds: null,
  superset: null,
  note: null,
  planned_sets: [],
  target_sets: null as number | null,
  target_reps: null as number | null,
  sets: [],
};

const pushDay = {
  id: DAY_ID,
  program_id: "p",
  name: "Poussée",
  position: 0,
  exercises: [
    {
      id: PLANNED_ID,
      day_id: DAY_ID,
      exercise_id: BENCH,
      exercise_name: "Développé couché",
      exercise_name_language: "fr",
      exercise_category: "chest",
      exercise_kind: "weight_reps",
      exercise_image: null,
      position: 0,
      target_sets: 3,
      target_reps: 8,
      rest_seconds: null,
      superset: null,
      note: null,
      sets: [],
    },
  ],
};

/**
 * Faux serveur qui garde son état : les écritures changent ce que relit l'écran, comme l'API
 * (une séance type est recopiée à la création, une séance terminée n'est plus en cours).
 */
function api({
  current = null as Workout | null,
  exercises = [] as (typeof benchItem)[],
  programs = [] as object[],
} = {}) {
  // Copies : le serveur simulé modifie ses lignes, jamais les données partagées des tests.
  const state = {
    current,
    exercises: exercises.map((one) => ({ ...one })),
    writes: [] as unknown[],
  };
  server.use(
    http.get("*/api/v1/workouts/", () =>
      HttpResponse.json({ items: state.current ? [state.current] : [], next_cursor: null }),
    ),
    http.get("*/api/v1/workouts/:id/", ({ params }) =>
      state.current?.id === params.id
        ? HttpResponse.json({ ...state.current, volume_kg: 0, exercises: state.exercises })
        : new HttpResponse(null, { status: 404 }),
    ),
    http.put("*/api/v1/workouts/:id/", async ({ request, params }) => {
      const id = String(params.id);
      const body = (await request.json()) as Omit<Workout, "id">;
      state.writes.push({ id, ...body });
      if (body.ended_at) {
        state.current = null;
      } else if (state.current?.id !== id) {
        state.current = { id, ...body };
        if (body.program_day_id === DAY_ID) {
          state.exercises = [
            {
              ...benchItem,
              id: await copiedExerciseId(id, PLANNED_ID),
              workout_id: id,
              target_sets: 3,
              target_reps: 8,
            },
          ];
        }
      }
      return HttpResponse.json({ id, ...body }, { status: 201 });
    }),
    http.put("*/api/v1/workout-exercises/:id/", async ({ request, params }) => {
      const id = String(params.id);
      const body = (await request.json()) as { position: number; exercise_id: string };
      state.writes.push({ id, ...body });
      const known = state.exercises.find((one) => one.id === id);
      if (known) {
        Object.assign(known, body, body.exercise_id === SQUAT ? squatNames : {});
        return HttpResponse.json({ id, ...body });
      }
      state.exercises.push({ ...benchItem, id, position: body.position });
      return HttpResponse.json({ id, ...body }, { status: 201 });
    }),
    http.delete("*/api/v1/workout-exercises/:id/", ({ params }) => {
      state.writes.push({ deleted: String(params.id) });
      state.exercises = state.exercises.filter((one) => one.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("*/api/v1/custom-exercises/", () => HttpResponse.json({ items: [] })),
    http.get("*/api/v1/exercises/", () =>
      HttpResponse.json({
        items: [
          {
            id: BENCH,
            name: "Développé couché",
            name_language: "fr",
            category: "chest",
            kind: "weight_reps",
            muscles: [],
            equipment: [],
          },
          {
            id: SQUAT,
            name: "Squat",
            name_language: "fr",
            category: "legs",
            kind: "weight_reps",
            muscles: [],
            equipment: [],
          },
        ],
        next_cursor: null,
      }),
    ),
    http.get("*/api/v1/exercise-filters/", () =>
      HttpResponse.json({ categories: [], muscles: [], equipment: [] }),
    ),
    http.get("*/api/v1/me/profile/", () => new HttpResponse(null, { status: 404 })),
    http.get("*/api/v1/me/", () => HttpResponse.json({ id: ACCOUNT, email: "a@example.com" })),
    http.get("*/api/v1/programs/", () => HttpResponse.json(programs)),
    http.get("*/api/v1/exercises/:id/last-sets/", () => HttpResponse.json({ sets: [] })),
  );
  return state;
}

describe("WorkoutSession", () => {
  it("démarre une séance avec un identifiant v4 généré par le client", async () => {
    const state = api();
    const user = userEvent.setup();
    renderWithQuery(<WorkoutSession />);

    await user.click(await screen.findByRole("button", { name: "Démarrer une séance" }));

    expect(await screen.findByText("Ajoutez un premier exercice pour commencer.")).toBeVisible();
    await waitFor(() => {
      expect(state.writes).toEqual([
        {
          id: expect.stringMatching(UUID_V4) as string,
          started_at: expect.any(String) as string,
          ended_at: null,
        },
      ]);
    });
    expect(screen.getByText("Ajoutez un premier exercice pour commencer.")).toBeVisible();
  });

  it("démarre une séance type avec ses exercices affichés tout de suite", async () => {
    const state = api({
      programs: [{ id: "5b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", name: "PPL", days: [pushDay] }],
    });
    const user = userEvent.setup();
    renderWithQuery(<WorkoutSession />);

    await user.click(await screen.findByRole("button", { name: "Démarrer Poussée (PPL)" }));

    // Carte affichée tout de suite, avant la réponse du serveur (copie de la séance type).
    expect(await screen.findByRole("region", { name: "Développé couché" })).toBeVisible();
    await waitFor(() => {
      expect(state.writes).toEqual([
        {
          id: expect.stringMatching(UUID_V4) as string,
          started_at: expect.any(String) as string,
          ended_at: null,
          program_day_id: DAY_ID,
        },
      ]);
    });
    // Relue sur le serveur : la même carte, sous l'identifiant dérivé par l'API.
    expect(await screen.findByRole("button", { name: "Valider la série 1" })).toBeVisible();
    expect(screen.getAllByRole("region", { name: "Développé couché" })).toHaveLength(1);
  });

  it("invite à créer un programme quand il n'y a aucune séance type", async () => {
    api();
    renderWithQuery(<WorkoutSession />);

    expect(
      await screen.findByText(
        "Aucune séance type pour l’instant : créez un programme pour démarrer en un appui.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Mes programmes" })).toHaveAttribute(
      "href",
      "/seance/programmes",
    );
  });

  it("reprend la séance en cours et ajoute un exercice à la suite, en une nouvelle carte", async () => {
    const state = api({ current: ongoing, exercises: [benchItem] });
    const user = userEvent.setup();
    renderWithQuery(<WorkoutSession />);

    expect(await screen.findByRole("region", { name: "Développé couché" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Ajouter un exercice" }));
    await user.click(await screen.findByRole("button", { name: /Développé couché/ }));

    await waitFor(() => {
      expect(screen.getAllByRole("region", { name: "Développé couché" })).toHaveLength(2);
    });
    await waitFor(() => {
      expect(state.writes).toEqual([
        {
          id: expect.stringMatching(UUID_V4) as string,
          workout_id: WORKOUT_ID,
          exercise_id: BENCH,
          position: 1,
        },
      ]);
    });
  });

  it("annonce un exercice refusé par le serveur et le retire de la séance", async () => {
    api({ current: ongoing });
    server.use(
      http.put("*/api/v1/workout-exercises/:id/", () => new HttpResponse(null, { status: 422 })),
    );
    const user = userEvent.setup();
    renderWithQuery(<WorkoutSession />);

    await user.click(await screen.findByRole("button", { name: "Ajouter un exercice" }));
    await user.click(await screen.findByRole("button", { name: /Développé couché/ }));

    expect(await screen.findByText(ADD_REFUSED)).toBeVisible();
    expect(await screen.findByText("Ajoutez un premier exercice pour commencer.")).toBeVisible();
  });

  it("démarre puis termine une séance hors ligne, envoyées dans l'ordre au retour du réseau", async () => {
    const state = api();
    const user = userEvent.setup();
    const { queryClient } = renderWithQuery(<WorkoutSession />);
    const start = await screen.findByRole("button", { name: "Démarrer une séance" });
    await waitFor(() => {
      expect(
        queryClient.getQueriesData({ queryKey: ["get", "/api/v1/me/"] })[0]?.[1],
      ).toBeDefined();
    });

    onlineManager.setOnline(false);
    try {
      await user.click(start);
      expect(await screen.findByText("Ajoutez un premier exercice pour commencer.")).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Terminer la séance" }));
      await user.click(screen.getByRole("button", { name: "Enregistrer la séance" }));

      expect(await screen.findByText(FINISHED_OFFLINE)).toBeVisible();
      expect(
        screen.getByText("2 saisies en attente d’envoi, gardées sur cet appareil."),
      ).toBeVisible();
      expect(state.writes).toEqual([]);
    } finally {
      onlineManager.setOnline(true);
    }

    await waitFor(() => {
      expect(state.writes).toEqual([
        expect.objectContaining({ ended_at: null }),
        expect.objectContaining({ ended_at: expect.any(String) as string }),
      ]);
    });
    await waitFor(() => {
      expect(screen.queryByText(/en attente d’envoi/)).toBeNull();
    });
    expect(screen.getByRole("button", { name: "Démarrer une séance" })).toBeVisible();
  });

  it("termine la séance avec un nom et une description, puis en montre le bilan", async () => {
    const state = api({ current: ongoing });
    const user = userEvent.setup();
    renderWithQuery(<WorkoutSession />);

    await user.click(await screen.findByRole("button", { name: "Terminer la séance" }));
    expect(screen.getByRole("heading", { name: "Terminer la séance" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Continuer la séance" }));
    expect(state.writes).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Terminer la séance" }));
    const name = screen.getByRole("textbox", { name: "Nom de la séance" });
    expect((name as HTMLInputElement).value).toMatch(/^Séance du /);
    await user.clear(name);
    await user.type(name, "Push lourd");
    await user.type(screen.getByRole("textbox", { name: "Description" }), "Bonne forme");
    await user.click(screen.getByRole("button", { name: "Enregistrer la séance" }));

    expect(await screen.findByText(FINISHED)).toBeVisible();
    expect(screen.getByRole("heading", { name: "Push lourd" })).toBeVisible();
    await waitFor(() => {
      expect(state.writes).toEqual([
        {
          id: WORKOUT_ID,
          started_at: STARTED,
          ended_at: expect.any(String) as string,
          name: "Push lourd",
          note: "Bonne forme",
        },
      ]);
    });
    expect(screen.getByRole("button", { name: "Démarrer une séance" })).toBeVisible();
    // Séance libre : rien à reporter dans une routine.
    expect(screen.queryByRole("button", { name: "Mettre à jour la routine" })).toBeNull();
  });

  it("propose de mettre à jour la routine suivie une fois la séance terminée", async () => {
    api({ current: { ...ongoing, program_day_id: DAY_ID } });
    const user = userEvent.setup();
    renderWithQuery(<WorkoutSession />);

    await user.click(await screen.findByRole("button", { name: "Terminer la séance" }));
    await user.click(screen.getByRole("button", { name: "Enregistrer la séance" }));

    expect(await screen.findByRole("heading", { name: "Routine suivie" })).toBeVisible();
    expect(await screen.findByRole("button", { name: "Mettre à jour la routine" })).toBeVisible();
  });

  it("annonce une panne et permet de réessayer", async () => {
    let calls = 0;
    server.use(
      http.get("*/api/v1/workouts/", () => {
        calls += 1;
        return calls === 1
          ? new HttpResponse(null, { status: 503 })
          : HttpResponse.json({ items: [], next_cursor: null });
      }),
    );
    const user = userEvent.setup();
    renderWithQuery(<WorkoutSession />);

    expect(await screen.findByText(WORKOUT_UNAVAILABLE)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Réessayer" }));

    expect(await screen.findByRole("button", { name: "Démarrer une séance" })).toBeVisible();
  });

  describe("options d'un exercice", () => {
    const rowItem = {
      ...benchItem,
      id: "3b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed",
      exercise_id: "8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a09",
      exercise_name: "Rowing",
      exercise_category: "back",
      position: 1,
    };

    async function openOptions(name: string) {
      const user = userEvent.setup();
      renderWithQuery(<WorkoutSession />);
      await user.click(await screen.findByRole("button", { name: `Options de ${name}` }));
      return user;
    }

    it("montre durée, volume et séries de la séance", async () => {
      api({ current: ongoing, exercises: [benchItem] });
      renderWithQuery(<WorkoutSession />);

      expect(await screen.findByText("Durée")).toBeVisible();
      expect(screen.getByText("Volume").nextElementSibling).toHaveTextContent("0 kg");
      expect(screen.getByText("Séries").nextElementSibling).toHaveTextContent("0");
    });

    it("enregistre une note et un repos propres à l'exercice", async () => {
      const state = api({ current: ongoing, exercises: [benchItem] });
      const user = await openOptions("Développé couché");

      await user.type(screen.getByRole("textbox", { name: "Note de l’exercice" }), "Banc cran 3");
      await user.selectOptions(
        screen.getByRole("combobox", { name: "Repos après chaque série" }),
        "90",
      );

      await waitFor(() => {
        expect(state.writes.at(-1)).toEqual({
          id: benchItem.id,
          workout_id: WORKOUT_ID,
          exercise_id: BENCH,
          position: 0,
          rest_seconds: 90,
          superset: null,
          note: "Banc cran 3",
        });
      });
    });

    it("descend un exercice et le lie au suivant en superset", async () => {
      const state = api({ current: ongoing, exercises: [benchItem, rowItem] });
      const user = await openOptions("Développé couché");

      await user.click(screen.getByRole("button", { name: "Superset avec l’exercice suivant" }));
      await waitFor(() => {
        expect(screen.getAllByText("Superset 1")).toHaveLength(2);
      });
      await user.click(screen.getByRole("button", { name: "Descendre" }));

      await waitFor(() => {
        const headings = screen.getAllByRole("heading", { level: 2 }).map((one) => one.textContent);
        expect(headings.indexOf("Rowing")).toBeLessThan(headings.indexOf("Développé couché"));
      });
      await waitFor(() => {
        expect(state.writes.slice(-2)).toEqual([
          expect.objectContaining({ id: rowItem.id, position: 0, superset: 1 }),
          expect.objectContaining({ id: benchItem.id, position: 1, superset: 1 }),
        ]);
      });
    });

    it("remplace un exercice par un autre du catalogue", async () => {
      const state = api({ current: ongoing, exercises: [benchItem] });
      const user = await openOptions("Développé couché");

      await user.click(screen.getByRole("button", { name: "Remplacer l’exercice" }));
      expect(screen.getByRole("heading", { name: "Remplacer Développé couché" })).toBeVisible();
      await user.click(await screen.findByRole("button", { name: /^Squat/ }));

      expect(await screen.findByRole("region", { name: "Squat" })).toBeVisible();
      await waitFor(() => {
        expect(state.writes.at(-1)).toEqual(
          expect.objectContaining({ id: benchItem.id, exercise_id: SQUAT, position: 0 }),
        );
      });
    });

    it("retire un exercice après confirmation et rend le focus à l'ajout", async () => {
      const state = api({ current: ongoing, exercises: [benchItem] });
      const user = await openOptions("Développé couché");

      await user.click(screen.getByRole("button", { name: "Retirer l’exercice" }));
      expect(screen.getByText("Retirer Développé couché de la séance ?")).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Retirer" }));

      expect(screen.queryByRole("region", { name: "Développé couché" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Ajouter un exercice" })).toHaveFocus();
      expect(screen.getByText("Développé couché retiré de la séance.")).toBeVisible();
      await waitFor(() => {
        expect(state.writes).toEqual([{ deleted: benchItem.id }]);
      });
    });
  });
});
