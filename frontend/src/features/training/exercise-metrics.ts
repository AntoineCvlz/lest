import type { Schemas } from "@/shared/api/client";

import type { ExerciseKind } from "./set-columns";

type SetOut = Schemas["SetOut"];
export type OneRmFormula = "epley" | "brzycki";

/** Grandeur suivie par séance sur la fiche d'exercice (onglet Résumé). */
export type Metric =
  | "heaviest"
  | "one_rep_max"
  | "best_set_volume"
  | "total_volume"
  | "most_reps"
  | "total_reps"
  | "longest_duration"
  | "total_duration"
  | "total_distance"
  | "longest_distance";

/** Unité d'affichage d'une grandeur : charge, répétitions, durée ou distance. */
export type MetricUnit = "kg" | "reps" | "seconds" | "meters";

export const METRICS: Readonly<Record<Metric, { label: string; unit: MetricUnit }>> = {
  heaviest: { label: "Charge max", unit: "kg" },
  one_rep_max: { label: "1RM estimé", unit: "kg" },
  best_set_volume: { label: "Meilleure série (volume)", unit: "kg" },
  total_volume: { label: "Volume total", unit: "kg" },
  most_reps: { label: "Répétitions max", unit: "reps" },
  total_reps: { label: "Répétitions totales", unit: "reps" },
  longest_duration: { label: "Durée max", unit: "seconds" },
  total_duration: { label: "Durée totale", unit: "seconds" },
  total_distance: { label: "Distance totale", unit: "meters" },
  longest_distance: { label: "Distance max", unit: "meters" },
};

/** Grandeurs proposées selon ce qu'on note à chaque série (ADR 0017), la première par défaut. */
export const METRICS_BY_KIND: Readonly<Record<ExerciseKind, readonly Metric[]>> = {
  weight_reps: ["heaviest", "one_rep_max", "best_set_volume", "total_volume"],
  weighted_reps: ["heaviest", "best_set_volume", "total_volume", "most_reps"],
  reps: ["most_reps", "total_reps"],
  assisted_reps: ["most_reps", "total_reps"],
  duration: ["longest_duration", "total_duration"],
  distance_duration: ["total_distance", "total_duration", "longest_distance"],
  weight_distance: ["heaviest", "longest_distance"],
};

// Plage où chaque formule reste fiable, comme l'API (`one_rep_max.py`).
const MAX_REPS: Readonly<Record<OneRmFormula, number>> = { epley: 12, brzycki: 10 };

/** 1RM estimé comme l'API : Epley ou Brzycki, `null` hors de la plage de la formule. */
export function estimateOneRepMax(
  weight: number,
  reps: number,
  formula: OneRmFormula,
): number | null {
  if (weight <= 0 || reps < 1 || reps > MAX_REPS[formula]) return null;
  if (reps === 1) return weight;
  if (formula === "brzycki") return (weight * 36) / (37 - reps);
  return weight * (1 + reps / 30);
}

function working(sets: readonly SetOut[]): SetOut[] {
  return sets.filter((one) => one.set_type !== "warmup");
}

function largest(values: number[]): number | null {
  return values.length === 0 ? null : Math.max(...values);
}

function total(values: number[]): number | null {
  return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0);
}

/**
 * Valeur d'une grandeur pour les séries d'une séance (séries de travail seulement, comme les
 * records et le volume, CLAUDE.md), ou `null` si la séance n'en dit rien.
 */
export function metricValue(
  metric: Metric,
  sets: readonly SetOut[],
  formula: OneRmFormula = "epley",
): number | null {
  const rows = working(sets);
  const loaded = rows.filter((one) => one.weight_kg !== null && one.reps !== null);
  const pick = (field: "weight_kg" | "reps" | "duration_s" | "distance_m") =>
    rows.flatMap((one) => {
      const value = one[field];
      return value === null ? [] : [value];
    });
  switch (metric) {
    case "heaviest":
      return largest(pick("weight_kg"));
    case "one_rep_max":
      return largest(
        loaded.flatMap((one) => {
          const estimate = estimateOneRepMax(one.weight_kg ?? 0, one.reps ?? 0, formula);
          return estimate === null ? [] : [estimate];
        }),
      );
    case "best_set_volume":
      return largest(loaded.map((one) => (one.weight_kg ?? 0) * (one.reps ?? 0)));
    case "total_volume":
      return total(loaded.map((one) => (one.weight_kg ?? 0) * (one.reps ?? 0)));
    case "most_reps":
      return largest(pick("reps"));
    case "total_reps":
      return total(pick("reps"));
    case "longest_duration":
      return largest(pick("duration_s"));
    case "total_duration":
      return total(pick("duration_s"));
    case "total_distance":
      return total(pick("distance_m"));
    case "longest_distance":
      return largest(pick("distance_m"));
  }
}
