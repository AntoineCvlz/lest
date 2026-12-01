import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import type { Schemas } from "@/shared/api/client";
import { server } from "@/shared/test/msw-server";
import { renderWithQuery } from "@/shared/test/render";

import { copiedExerciseId } from "./pending-workouts";
import { ALREADY_ONGOING, WorkoutActions } from "./workout-actions";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const PAST_ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const ITEM_ID = "2b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const FOLDER_ID = "5b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const past = {
  id: PAST_ID,
  started_at: "2026-10-30T17:05:00Z",
  ended_at: "2026-10-30T18:05:00Z",
  program_day_id: null,
  name: "Push lourd",
  note: null,
  avg_heart_rate: null,
  feeling: null,
  volume_kg: 640,
  exercises: [
    {
      id: ITEM_ID,
      workout_id: PAST_ID,
      exercise_id: "8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a01",
      exercise_name: "Développé couché",
      exercise_name_language: "fr",
      exercise_category: "chest",
      exercise_kind: "weight_reps",
      exercise_image: null,
      position: 0,
      rest_seconds: 150,
      superset: null,
      note: null,
      planned_sets: [],
      target_sets: null,
      target_reps: null,
      sets: [
        { id: "s1", position: 0, set_type: "warmup", weight_kg: 40, reps: 10, records: [] },
        { id: "s2", position: 1, set_type: "normal", weight_kg: 80, reps: 8, records: [] },
      ],
    },
  ],
} as unknown as Schemas["WorkoutDetailOut"];

function api({ ongoing = false, folders = [] as object[] } = {}) {
  const writes: { method: string; path: string; body: unknown }[] = [];
  server.use(
    http.get("*/api/v1/workouts/", () =>
      HttpResponse.json({
        items: ongoing ? [{ ...past, id: "9b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed" }] : [],
        next_cursor: null,
      }),
    ),
    http.get("*/api/v1/programs/", () => HttpResponse.json(folders)),
    http.get("*/api/v1/me/", () =>
      HttpResponse.json({ id: "a9d6bcd0-bbfd-4b2d-9b5d-ab8dfbbd4bed", email: "a@example.com" }),
    ),
    http.put("*/api/v1/workouts/:id/", async ({ request, params }) => {
      const body = await request.json();
      writes.push({ method: "PUT", path: `workouts/${String(params.id)}`, body });
      return HttpResponse.json({ id: params.id, ...(body as object) }, { status: 201 });
    }),
    http.put("*/api/v1/programs/:id/", async ({ request, params }) => {
      const body = (await request.json()) as { name: string };
      writes.push({ method: "PUT", path: `programs/${String(params.id)}`, body });
      return HttpResponse.json({ id: params.id, name: body.name }, { status: 201 });
    }),
    http.post("*/api/v1/workouts/:id/save-as-routine/", async ({ request }) => {
      const body = (await request.json()) as { program_id: string };
      writes.push({ method: "POST", path: "save-as-routine", body });
      return HttpResponse.json({ id: body.program_id, name: "Mes routines", days: [] });
    }),
  );
  return writes;
}

describe("WorkoutActions", () => {
  beforeEach(() => {
    push.mockClear();
  });

  it("copie la séance : exercices et séries faites proposés, puis retour à la séance", async () => {
    const writes = api();
    const user = userEvent.setup();
    renderWithQuery(<WorkoutActions workout={past} />);

    await user.click(await screen.findByRole("button", { name: "Copier la séance" }));

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/seance");
    });
    await waitFor(() => {
      expect(writes).toEqual([
        {
          method: "PUT",
          path: expect.stringMatching(/^workouts\//) as string,
          body: {
            started_at: expect.any(String) as string,
            ended_at: null,
            copy_of_workout_id: PAST_ID,
          },
        },
      ]);
    });
    expect(writes[0]?.path.split("/")[1]).toMatch(UUID_V4);
  });

  it("calcule les identifiants recopiés comme l'API", async () => {
    // Même calcul que pour une routine : une séance copiée hors ligne reçoit ses séries.
    expect(await copiedExerciseId(PAST_ID, ITEM_ID)).toMatch(UUID_V4);
  });

  it("refuse de copier pendant une séance en cours", async () => {
    const writes = api({ ongoing: true });
    const user = userEvent.setup();
    renderWithQuery(<WorkoutActions workout={past} />);

    const copy = await screen.findByRole("button", { name: "Copier la séance" });
    await waitFor(() => {
      expect(copy).toBeEnabled();
    });
    await user.click(copy);

    expect(await screen.findByText(ALREADY_ONGOING)).toBeVisible();
    expect(writes).toEqual([]);
    expect(push).not.toHaveBeenCalled();
  });

  it("enregistre la séance comme routine d'un dossier existant", async () => {
    const writes = api({ folders: [{ id: FOLDER_ID, name: "PPL", days: [] }] });
    const user = userEvent.setup();
    renderWithQuery(<WorkoutActions workout={past} />);

    await user.click(await screen.findByRole("button", { name: "Enregistrer comme routine" }));
    expect(await screen.findByRole("combobox", { name: "Dossier" })).toHaveValue(FOLDER_ID);
    expect(screen.getByRole("textbox", { name: "Nom de la routine" })).toHaveValue("Push lourd");
    await user.click(screen.getByRole("button", { name: "Enregistrer la routine" }));

    expect(
      await screen.findByText("Routine « Push lourd » enregistrée dans « Mes routines »."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Voir le dossier" })).toHaveAttribute(
      "href",
      `/seance/programmes/${FOLDER_ID}`,
    );
    expect(writes).toEqual([
      {
        method: "POST",
        path: "save-as-routine",
        body: {
          program_id: FOLDER_ID,
          day_id: expect.stringMatching(UUID_V4) as string,
          name: "Push lourd",
        },
      },
    ]);
  });

  it("crée d'abord un dossier quand il n'y en a aucun", async () => {
    const writes = api();
    const user = userEvent.setup();
    renderWithQuery(<WorkoutActions workout={past} />);

    await user.click(await screen.findByRole("button", { name: "Enregistrer comme routine" }));
    expect(screen.getByRole("textbox", { name: "Nom du nouveau dossier" })).toHaveValue(
      "Mes routines",
    );
    await user.click(screen.getByRole("button", { name: "Enregistrer la routine" }));

    await waitFor(() => {
      expect(writes.map((one) => one.method)).toEqual(["PUT", "POST"]);
    });
    expect(writes[0]?.body).toEqual({ name: "Mes routines" });
  });
});
