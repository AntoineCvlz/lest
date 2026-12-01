import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useState } from "react";

import type { Schemas } from "@/shared/api/client";
import { server } from "@/shared/test/msw-server";
import { renderWithQuery } from "@/shared/test/render";

import { ExerciseCard } from "./exercise-card";
import { parseDuration } from "./set-columns";
import type { RestTimer } from "./use-rest-timer";
import { useWorkout } from "./use-workout";

type SetOut = Schemas["SetOut"];
type Item = Schemas["WorkoutExerciseDetailOut"];

const WORKOUT_ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const ITEM_ID = "2b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const BENCH = "8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a01";

function set(
  weight_kg: number | null,
  reps: number | null,
  overrides: Partial<SetOut> = {},
): SetOut {
  return {
    id: crypto.randomUUID(),
    workout_exercise_id: ITEM_ID,
    position: 0,
    weight_kg,
    reps,
    rpe: null,
    set_type: "normal",
    duration_s: null,
    distance_m: null,
    performed_at: "2026-10-23T18:00:00Z",
    records: [],
    ...overrides,
  };
}

function item(overrides: Partial<Item> = {}): Item {
  return {
    id: ITEM_ID,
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
    target_sets: null,
    target_reps: null,
    sets: [],
    ...overrides,
  };
}

const timer: RestTimer = {
  remaining: null,
  duration: 120,
  finished: false,
  start: vi.fn(),
  adjust: vi.fn(),
  stop: vi.fn(),
};

/** Faux serveur avec état : la séance relue montre les séries écrites et supprimées. */
function api(current: Item, lastTime: SetOut[] = []) {
  const state = { item: current, bodies: [] as Record<string, unknown>[], deleted: [] as string[] };
  server.use(
    http.get("*/api/v1/me/", () => HttpResponse.json({ id: "a", email: "a@example.com" })),
    http.get(`*/api/v1/exercises/${BENCH}/last-sets/`, () => HttpResponse.json({ sets: lastTime })),
    http.get(`*/api/v1/workouts/${WORKOUT_ID}/`, () =>
      HttpResponse.json({
        id: WORKOUT_ID,
        started_at: "2026-10-30T17:00:00Z",
        ended_at: null,
        volume_kg: 0,
        exercises: [state.item],
      }),
    ),
    http.put("*/api/v1/sets/:id/", async ({ request, params }) => {
      const body = (await request.json()) as Record<string, unknown>;
      state.bodies.push(body);
      const saved = set(null, null, {
        id: String(params.id),
        position: Number(body.position),
        set_type: body.set_type as SetOut["set_type"],
        weight_kg: body.weight_kg === null ? null : Number(body.weight_kg),
        reps: body.reps as number | null,
        duration_s: body.duration_s as number | null,
        distance_m: body.distance_m === null ? null : Number(body.distance_m),
      });
      state.item = {
        ...state.item,
        sets: [...state.item.sets.filter((one) => one.id !== saved.id), saved],
      };
      return HttpResponse.json(saved, { status: 201 });
    }),
    http.delete("*/api/v1/sets/:id/", ({ params }) => {
      state.deleted.push(String(params.id));
      state.item = { ...state.item, sets: state.item.sets.filter((one) => one.id !== params.id) };
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return state;
}

/** La carte lue dans la séance en cache, comme sur l'écran de séance. */
function Screen() {
  const workout = useWorkout(WORKOUT_ID);
  const [announce, setAnnounce] = useState("");
  const current = workout.data?.exercises[0];
  return (
    <>
      <p role="status">{announce}</p>
      {current && (
        <ExerciseCard
          workoutId={WORKOUT_ID}
          item={current}
          system="metric"
          timer={timer}
          onAnnounce={setAnnounce}
        />
      )}
    </>
  );
}

describe("parseDuration", () => {
  it("lit des minutes, m:ss et h:mm:ss", () => {
    expect(parseDuration("45")).toBe(2700);
    expect(parseDuration("2:30")).toBe(150);
    expect(parseDuration("1:05:00")).toBe(3900);
    expect(parseDuration("1:75")).toBeNull();
    expect(parseDuration("abc")).toBeNull();
  });
});

describe("ExerciseCard", () => {
  beforeEach(() => {
    vi.mocked(timer.start).mockClear();
  });

  it("pré-remplit, montre la dernière fois et valide une série d'un appui", async () => {
    const state = api(item(), [set(80, 8), set(82.5, 6)]);
    const user = userEvent.setup();
    renderWithQuery(<Screen />);

    const table = await screen.findByRole("table", { name: "Séries : Développé couché" });
    expect(within(table).getByText("80 kg × 8")).toBeVisible();
    expect(screen.getByRole("textbox", { name: "kg, série 1" })).toHaveValue("80");
    await user.click(screen.getByRole("button", { name: "Valider la série 1" }));

    await waitFor(() => {
      expect(state.bodies.at(-1)).toMatchObject({
        weight_kg: "80.00",
        reps: 8,
        set_type: "normal",
      });
    });
    expect(await screen.findByRole("button", { name: "Série 1 faite : annuler" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(timer.start).toHaveBeenCalledOnce();
    expect(await screen.findByText("Série 1 validée.")).toBeVisible();
  });

  it("propose les séries prévues de la routine, échauffement repéré par sa lettre", async () => {
    const planned = (type: SetOut["set_type"], weight: number | null, reps: number) => ({
      set_type: type,
      weight_kg: weight,
      reps,
      duration_s: null,
      distance_m: null,
    });
    api(
      item({
        planned_sets: [
          planned("warmup", 40, 10),
          planned("normal", 80, 5),
          planned("normal", null, 5),
        ],
      }),
    );
    renderWithQuery(<Screen />);

    expect(
      await screen.findByRole("button", { name: "Série 1, échauffement : type et RPE" }),
    ).toHaveTextContent("É");
    expect(screen.getByRole("textbox", { name: "kg, série 1" })).toHaveValue("40");
    expect(screen.getByRole("textbox", { name: "Reps, série 2" })).toHaveValue("5");
    expect(screen.getByRole("button", { name: "Valider la série 3" })).toBeVisible();
  });

  it("décocher supprime la série et garde la ligne", async () => {
    const state = api(item({ sets: [set(80, 8)] }));
    const user = userEvent.setup();
    renderWithQuery(<Screen />);

    await user.click(await screen.findByRole("button", { name: "Série 1 faite : annuler" }));

    await waitFor(() => {
      expect(state.deleted).toHaveLength(1);
    });
    expect(await screen.findByRole("button", { name: "Valider la série 1" })).toBeVisible();
  });

  it("annonce un champ à corriger sans rien envoyer", async () => {
    const state = api(item());
    const user = userEvent.setup();
    renderWithQuery(<Screen />);

    const reps = await screen.findByRole("textbox", { name: "Reps, série 1" });
    await user.clear(reps);
    await user.click(screen.getByRole("button", { name: "Valider la série 1" }));

    expect(await screen.findByText("Série 1 : répétitions à corriger.")).toBeVisible();
    expect(reps).toHaveAttribute("aria-invalid", "true");
    expect(state.bodies).toHaveLength(0);
  });

  it("saisit une course en durée, distance facultative", async () => {
    const state = api(item({ exercise_name: "Course à pied", exercise_kind: "distance_duration" }));
    const user = userEvent.setup();
    renderWithQuery(<Screen />);

    const duration = await screen.findByRole("textbox", { name: "Durée, série 1" });
    await user.clear(duration);
    await user.type(duration, "31:30");
    // Distance facultative non notée : champ vide, pas « 0 ».
    expect(screen.getByRole("textbox", { name: "km, série 1" })).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Valider la série 1" }));

    await waitFor(() => {
      expect(state.bodies.at(-1)).toMatchObject({
        weight_kg: null,
        reps: null,
        duration_s: 1890,
        distance_m: null,
      });
    });
  });

  it("change le type d'une série au clavier et ajoute une ligne", async () => {
    const state = api(item());
    const user = userEvent.setup();
    renderWithQuery(<Screen />);

    await user.click(await screen.findByRole("button", { name: "Série 1 : type et RPE" }));
    await user.click(screen.getByRole("radio", { name: "Jusqu’à l’échec" }));
    await user.click(screen.getByRole("button", { name: "Valider la série 1" }));
    await waitFor(() => {
      expect(state.bodies.at(-1)).toMatchObject({ set_type: "failure" });
    });

    await user.click(screen.getByRole("button", { name: "Ajouter une série" }));
    expect(await screen.findByRole("button", { name: "Valider la série 2" })).toBeVisible();
  });

  it("donne les disques par côté pour la charge saisie", async () => {
    api(item(), [set(80, 8)]);
    const user = userEvent.setup();
    renderWithQuery(<Screen />);

    await user.click(await screen.findByRole("button", { name: "Série 1 : type et RPE" }));
    expect(screen.getByText("Par côté : 25 + 5 (barre de 20 kg).")).toBeVisible();
    const load = screen.getByRole("textbox", { name: "kg, série 1" });
    await user.clear(load);
    await user.type(load, "102,5");
    expect(screen.getByText("Par côté : 25 + 15 + 1,25 (barre de 20 kg).")).toBeVisible();
  });
});
