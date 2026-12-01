import type { QueryClient } from "@tanstack/react-query";

import { isWrite, pendingWrites, QUEUED_KEY } from "@/features/offline/queue";
import type { Schemas } from "@/shared/api/client";

import {
  ADD_EXERCISE,
  applyAddExercise,
  applyRemoveExercise,
  applyUpdateExercise,
  REMOVE_EXERCISE,
  UPDATE_EXERCISE,
  type AddExerciseVariables,
  type RemoveExerciseVariables,
  type UpdateExerciseVariables,
} from "./pending-workouts";
import type { NewSet } from "./use-sets";

type WorkoutDetail = Schemas["WorkoutDetailOut"];
type SetOut = Schemas["SetOut"];

export const SAVE_SET = [...QUEUED_KEY, "training", "save-set"] as const;
export const DELETE_SET = [...QUEUED_KEY, "training", "delete-set"] as const;

/** Série en file : tout est fixé à la saisie, l'envoi peut avoir lieu bien plus tard. */
export interface SaveSetVariables {
  account: string | null;
  workoutId: string;
  id: string;
  position: number;
  // `NewSet` avec son heure fixée à la saisie.
  set: NewSet & { performedAt: string };
}

export interface DeleteSetVariables {
  account: string | null;
  workoutId: string;
  set: SetOut;
}

/** Séance avec les séries de `itemId` transformées par `change`. */
function withSets(
  workout: WorkoutDetail,
  itemId: string,
  change: (sets: SetOut[]) => SetOut[],
): WorkoutDetail {
  return {
    ...workout,
    exercises: workout.exercises.map((item) =>
      item.id === itemId ? { ...item, sets: change(item.sets) } : item,
    ),
  };
}

/** Type envoyé : celui de la ligne, sinon échauffement ou série normale. */
export function setTypeOf(set: NewSet): SetOut["set_type"] {
  return set.setType ?? (set.isWarmup ? "warmup" : "normal");
}

/** La séance telle qu'elle sera une fois la série enregistrée. */
export function applySave(workout: WorkoutDetail, { id, position, set }: SaveSetVariables) {
  const shown: SetOut = {
    id,
    workout_exercise_id: set.workoutExerciseId,
    position,
    set_type: setTypeOf(set),
    weight_kg: set.weightKg,
    reps: set.reps,
    duration_s: set.durationS ?? null,
    distance_m: set.distanceM ?? null,
    rpe: set.rpe,
    performed_at: set.performedAt,
    // Recalculés par l'API (une modification peut retirer un record).
    records: [],
  };
  return withSets(workout, set.workoutExerciseId, (sets) =>
    sets.some((one) => one.id === id)
      ? sets.map((one) => (one.id === id ? shown : one))
      : [...sets, shown],
  );
}

/** La séance telle qu'elle sera une fois la série supprimée. */
export function applyDelete(workout: WorkoutDetail, { set }: DeleteSetVariables) {
  return withSets(workout, set.workout_exercise_id, (sets) =>
    sets.filter((kept) => kept.id !== set.id),
  );
}

/**
 * La séance lue sur le serveur, avec les exercices et séries encore en file réappliqués dans
 * l'ordre de saisie : une relecture (retour au premier plan, réseau instable) n'efface pas
 * l'affichage des saisies qui n'ont pas encore été envoyées.
 */
export function withPendingSets(queryClient: QueryClient, workout: WorkoutDetail): WorkoutDetail {
  return pendingWrites(queryClient).reduce((shown, { key, variables }) => {
    if (isWrite(key, ADD_EXERCISE)) {
      return applyAddExercise(shown, variables as AddExerciseVariables);
    }
    if (isWrite(key, UPDATE_EXERCISE)) {
      return applyUpdateExercise(shown, variables as UpdateExerciseVariables);
    }
    if (isWrite(key, REMOVE_EXERCISE)) {
      return applyRemoveExercise(shown, variables as RemoveExerciseVariables);
    }
    if (isWrite(key, SAVE_SET)) {
      const save = variables as SaveSetVariables;
      return save.workoutId === workout.id ? applySave(shown, save) : shown;
    }
    if (isWrite(key, DELETE_SET)) {
      const remove = variables as DeleteSetVariables;
      return remove.workoutId === workout.id ? applyDelete(shown, remove) : shown;
    }
    return shown;
  }, workout);
}
