import type { Schemas } from "@/shared/api/client";

import { initialMeasures, plannedMeasures, prefill } from "./set-defaults";

const WORKOUT_ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const ITEM_ID = "2b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const BENCH = "8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a01";

function set(weight_kg: number, reps: number, overrides: Partial<Schemas["SetOut"]> = {}) {
  return {
    id: crypto.randomUUID(),
    workout_exercise_id: ITEM_ID,
    position: 0,
    weight_kg,
    reps,
    rpe: null,
    set_type: "normal" as const,
    duration_s: null,
    distance_m: null,
    performed_at: "2026-10-23T18:00:00Z",
    records: [],
    ...overrides,
  };
}

function item(sets: Schemas["SetOut"][] = []): Schemas["WorkoutExerciseDetailOut"] {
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
    target_sets: null as number | null,
    target_reps: null as number | null,
    sets,
  };
}

describe("prefill", () => {
  it("reprend la dernière série de la séance, sinon la première série de travail de la fois d'avant", () => {
    const warmup = set(40, 10, { set_type: "warmup" });
    expect(prefill(item([set(85, 6)]), [set(80, 8)], "metric")).toEqual({
      weight: 85,
      reps: 6,
      reason: null,
    });
    expect(prefill(item(), [warmup, set(80, 8)], "metric")).toEqual({
      weight: 80,
      reps: 8,
      reason: null,
    });
    expect(prefill(item(), [], "metric")).toEqual({ weight: 20, reps: 8, reason: null });
    expect(prefill(item(), [], "imperial")).toEqual({ weight: 45, reps: 8, reason: null });
  });
});

describe("prefill avec une cible de programme", () => {
  const target = (sets: Schemas["SetOut"][] = []) => ({
    ...item(sets),
    target_sets: 3,
    target_reps: 8,
  });

  it("propose un pas de plus quand toutes les séries ont atteint la cible", () => {
    const last = [set(40, 10, { set_type: "warmup" }), set(80, 8), set(80, 9), set(80, 8)];

    expect(prefill(target(), last, "metric")).toEqual({
      weight: 82.5,
      reps: 8,
      reason: "Cible atteinte la dernière fois : +2,5 kg proposés.",
    });
    expect(prefill(target(), [set(102.06, 8), set(102.06, 8), set(102.06, 8)], "imperial")).toEqual(
      expect.objectContaining({ weight: 230 }) as object,
    );
  });

  it("garde la charge si une série ou le nombre de séries a manqué", () => {
    const missed = prefill(target(), [set(80, 8), set(80, 7), set(80, 8)], "metric");
    const short = prefill(target(), [set(80, 8), set(80, 8)], "metric");

    expect(missed).toEqual({
      weight: 80,
      reps: 8,
      reason: "Cible pas encore atteinte la dernière fois : même charge proposée.",
    });
    expect(short.weight).toBe(80);
  });

  it("vise les répétitions de la cible, sans historique comme en cours de séance", () => {
    expect(prefill(target(), [], "metric")).toEqual({ weight: 20, reps: 8, reason: null });
    expect(prefill(target([set(82.5, 6)]), [set(80, 8)], "metric")).toEqual({
      weight: 82.5,
      reps: 8,
      reason: null,
    });
  });
});

describe("initialMeasures et plannedMeasures", () => {
  it("part de zéro pour un lest, sans pas proposé pour une assistance", () => {
    const pullUp = { ...item(), exercise_kind: "weighted_reps" as const };
    expect(initialMeasures(pullUp, [], "metric").values.weight).toBe(0);
    const assisted = {
      ...item(),
      exercise_kind: "assisted_reps" as const,
      target_sets: 3,
      target_reps: 8,
    };
    const done = [set(20, 8), set(20, 8), set(20, 8)];
    expect(initialMeasures(assisted, done, "metric")).toMatchObject({
      values: { weight: 20, reps: 8 },
      reason: null,
    });
  });

  it("prend la série prévue de la routine, la proposition comblant ses vides", () => {
    const base = initialMeasures(item(), [set(80, 8)], "metric").values;
    const planned = {
      set_type: "normal" as const,
      weight_kg: null,
      reps: 5,
      duration_s: null,
      distance_m: null,
    };
    expect(plannedMeasures(planned, "weight_reps", "metric", base)).toMatchObject({
      weight: 80,
      reps: 5,
    });
    expect(plannedMeasures(undefined, "weight_reps", "metric", base)).toBe(base);
  });
});
