import type { Schemas } from "@/shared/api/client";
import { formatNumber, stepValue } from "@/shared/lib/number";
import {
  kilogramsToDisplay,
  metresToDistance,
  type UnitSystem,
  WEIGHT_UNITS,
} from "@/shared/lib/units";

import {
  defaultMeasures,
  distanceUnit,
  type ExerciseKind,
  type Measures,
  measuresOf,
} from "./set-columns";

type SetOut = Schemas["SetOut"];
type Item = Schemas["WorkoutExerciseDetailOut"];
type PlannedSet = Item["planned_sets"][number];

// Sans historique : barre olympique à vide et une série de 8.
const EMPTY_BAR = { metric: 20, imperial: 45 } as const;
const DEFAULT_REPS = 8;

/** Types où la charge progresse d'un pas quand la cible est atteinte (pas l'assistance). */
function isProgressive(kind: ExerciseKind): boolean {
  return kind === "weight_reps" || kind === "weighted_reps";
}

/**
 * Valeurs proposées pour la prochaine série, selon le type de l'exercice : charge et
 * répétitions par `prefill` pour les types à charge croissante, sinon les valeurs de la
 * dernière série (de la séance, sinon de la dernière fois), sinon celles par défaut.
 */
export function initialMeasures(
  item: Item,
  lastSets: SetOut[],
  system: UnitSystem,
): { values: Measures; reason: string | null } {
  const kind = item.exercise_kind;
  const fallback = defaultMeasures(kind, system);
  const working = lastSets.filter((one) => one.set_type !== "warmup");
  const reference = item.sets.at(-1) ?? working.at(0) ?? lastSets.at(0);
  const base = reference ? measuresOf(reference, kind, system, fallback) : fallback;
  if (!isProgressive(kind)) {
    return { values: { ...base, reps: item.target_reps ?? base.reps }, reason: null };
  }
  const suggestion = prefill(item, lastSets, system);
  return {
    values: { ...base, weight: reference ? suggestion.weight : base.weight, reps: suggestion.reps },
    reason: suggestion.reason,
  };
}

/** Charge et répétitions proposées, et pourquoi (`null` : rien à expliquer). */
export interface Suggestion {
  weight: number;
  reps: number;
  reason: string | null;
}

/**
 * Charge et répétitions proposées : dernière série de la séance, sinon la dernière fois.
 *
 * Exercice d'un programme (cible) : les répétitions visées ; et si toutes les séries de travail
 * de la dernière fois ont atteint la cible, un pas de plus (+2,5 kg, +5 lb), sinon la même
 * charge. La charge reste modifiable : c'est une suggestion.
 */
export function prefill(item: Item, lastSets: SetOut[], system: UnitSystem): Suggestion {
  const ownLast = item.sets.at(-1);
  const working = lastSets.filter((one) => one.set_type !== "warmup");
  const targetReps = item.target_reps;
  if (ownLast) {
    return {
      weight: kilogramsToDisplay(ownLast.weight_kg ?? 0, system),
      reps: targetReps ?? ownLast.reps ?? DEFAULT_REPS,
      reason: null,
    };
  }
  const reference = working.at(0) ?? lastSets.at(0);
  if (!reference) {
    return { weight: EMPTY_BAR[system], reps: targetReps ?? DEFAULT_REPS, reason: null };
  }
  const weight = kilogramsToDisplay(reference.weight_kg ?? 0, system);
  if (targetReps === null || item.target_sets === null) {
    return { weight, reps: reference.reps ?? DEFAULT_REPS, reason: null };
  }
  const reached =
    working.length >= item.target_sets && working.every((one) => (one.reps ?? 0) >= targetReps);
  const unit = WEIGHT_UNITS[system];
  return reached
    ? {
        weight: stepValue(weight, 1, { step: unit.step }),
        reps: targetReps,
        reason: `Cible atteinte la dernière fois : +${formatNumber(unit.step)} ${unit.symbol} proposés.`,
      }
    : {
        weight,
        reps: targetReps,
        reason: "Cible pas encore atteinte la dernière fois : même charge proposée.",
      };
}

/**
 * Valeurs d'une ligne à faire : la série prévue par la routine pour cette place, ses colonnes
 * vides complétées par la proposition (`base`).
 */
export function plannedMeasures(
  planned: PlannedSet | undefined,
  kind: ExerciseKind,
  system: UnitSystem,
  base: Measures,
): Measures {
  if (!planned) return base;
  const seconds = planned.duration_s;
  const distance =
    planned.distance_m === null
      ? base.distance
      : kind === "weight_distance"
        ? planned.distance_m
        : metresToDistance(planned.distance_m, system);
  return {
    weight:
      planned.weight_kg === null ? base.weight : kilogramsToDisplay(planned.weight_kg, system),
    reps: planned.reps ?? base.reps,
    minutes: seconds === null ? base.minutes : Math.floor(seconds / 60),
    seconds: seconds === null ? base.seconds : seconds % 60,
    distance: Math.min(distance, distanceUnit(kind, system).max),
  };
}
