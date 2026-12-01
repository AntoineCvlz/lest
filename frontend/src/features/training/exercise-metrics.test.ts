import type { Schemas } from "@/shared/api/client";

import { estimateOneRepMax, metricValue } from "./exercise-metrics";

type SetOut = Schemas["SetOut"];

function set(values: Partial<SetOut>): SetOut {
  return {
    set_type: "normal",
    weight_kg: null,
    reps: null,
    duration_s: null,
    distance_m: null,
    ...values,
  } as SetOut;
}

const BENCH = [
  set({ set_type: "warmup", weight_kg: 100, reps: 10 }),
  set({ weight_kg: 80, reps: 8 }),
  set({ weight_kg: 85, reps: 5 }),
  set({ set_type: "drop", weight_kg: 60, reps: 12 }),
];

describe("estimateOneRepMax", () => {
  it("suit les formules et leurs plages, comme l'API", () => {
    expect(estimateOneRepMax(100, 1, "epley")).toBe(100);
    expect(estimateOneRepMax(90, 6, "epley")).toBeCloseTo(108);
    expect(estimateOneRepMax(90, 6, "brzycki")).toBeCloseTo(104.516, 2);
    expect(estimateOneRepMax(60, 13, "epley")).toBeNull();
    expect(estimateOneRepMax(60, 11, "brzycki")).toBeNull();
    expect(estimateOneRepMax(0, 5, "epley")).toBeNull();
  });
});

describe("metricValue", () => {
  it("ignore l'échauffement pour la charge, le 1RM et le volume", () => {
    expect(metricValue("heaviest", BENCH)).toBe(85);
    expect(metricValue("one_rep_max", BENCH)).toBeCloseTo(80 * (1 + 8 / 30));
    expect(metricValue("best_set_volume", BENCH)).toBe(720);
    expect(metricValue("total_volume", BENCH)).toBe(640 + 425 + 720);
    expect(metricValue("total_reps", BENCH)).toBe(25);
  });

  it("additionne durées et distances, et ne dit rien sans valeur", () => {
    const run = [set({ duration_s: 1800, distance_m: 5000 }), set({ duration_s: 600 })];

    expect(metricValue("total_duration", run)).toBe(2400);
    expect(metricValue("total_distance", run)).toBe(5000);
    expect(metricValue("longest_distance", run)).toBe(5000);
    expect(metricValue("heaviest", run)).toBeNull();
    expect(metricValue("total_volume", [])).toBeNull();
  });
});
