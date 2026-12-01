import type { Schemas } from "@/shared/api/client";

import { applyRemoveExercise, applyUpdateExercise } from "./pending-workouts";
import { elapsedText, sessionVolume } from "./session-stats";

type Workout = Schemas["WorkoutDetailOut"];
type Item = Workout["exercises"][number];
type SetOut = Schemas["SetOut"];

const WORKOUT_ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";

function set(set_type: SetOut["set_type"], weight_kg: number | null, reps: number | null) {
  return { set_type, weight_kg, reps } as SetOut;
}

function item(id: string, position: number, overrides: Partial<Item> = {}): Item {
  return {
    id,
    workout_id: WORKOUT_ID,
    position,
    exercise_kind: "weight_reps",
    sets: [],
    ...overrides,
  } as Item;
}

function workout(exercises: Item[]): Workout {
  return { id: WORKOUT_ID, exercises } as Workout;
}

describe("sessionVolume", () => {
  it("additionne charge × reps des séries de travail des exercices à charge", () => {
    const shown = workout([
      item("a", 0, {
        sets: [set("warmup", 40, 10), set("normal", 80, 8), set("drop", 60, 10)],
      }),
      // Traction assistée : l'assistance ne compte pas dans le volume.
      item("b", 1, { exercise_kind: "assisted_reps", sets: [set("normal", 20, 10)] }),
      item("c", 2, { exercise_kind: "duration", sets: [set("normal", null, null)] }),
    ]);

    expect(sessionVolume(shown)).toBe(80 * 8 + 60 * 10);
  });
});

describe("elapsedText", () => {
  it.each([
    [5, "0:05"],
    [725, "12:05"],
    [3750, "1:02:30"],
  ])("%i s → %s", (seconds, text) => {
    expect(elapsedText(seconds)).toBe(text);
  });
});

describe("exercices modifiés en file", () => {
  it("remplace la ligne en gardant ses séries, puis trie par place", () => {
    const done = [set("normal", 80, 8)];
    const shown = workout([item("a", 0, { sets: done }), item("b", 1)]);

    const moved = applyUpdateExercise(shown, {
      account: null,
      item: item("a", 2, { note: "Banc cran 3" }),
    });

    expect(moved.exercises.map((one) => one.id)).toEqual(["b", "a"]);
    expect(moved.exercises[1]).toMatchObject({ note: "Banc cran 3", sets: done });
  });

  it("retire la ligne de sa séance seulement", () => {
    const shown = workout([item("a", 0), item("b", 1)]);

    expect(
      applyRemoveExercise(shown, { account: null, workoutId: WORKOUT_ID, itemId: "a" }).exercises,
    ).toEqual([item("b", 1)]);
    expect(applyRemoveExercise(shown, { account: null, workoutId: "autre", itemId: "a" })).toBe(
      shown,
    );
  });
});
