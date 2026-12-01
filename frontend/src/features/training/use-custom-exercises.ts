import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { OFFLINE_MAX_AGE } from "@/features/offline/storage";
import { fetchClient, type Schemas } from "@/shared/api/client";

import { CUSTOM_EXERCISES_KEY } from "./query-keys";
import { newId } from "./use-workout";

type CustomExercise = Schemas["ExerciseDetailOut"];
export type ExerciseKind = Schemas["CustomExerciseIn"]["kind"];

/** Écriture refusée : statut HTTP et, pour un 422, les codes d'erreur de l'API. */
export class CustomExerciseRefused extends Error {
  constructor(
    readonly status: number,
    readonly codes: readonly string[] = [],
  ) {
    super(`Exercice perso : réponse ${String(status)}`);
  }
}

/** Exercices perso du compte, archivés compris (300 au plus, une seule page). */
export function useCustomExercises() {
  return useQuery({
    queryKey: CUSTOM_EXERCISES_KEY,
    queryFn: async (): Promise<CustomExercise[]> => {
      const { data, response } = await fetchClient.GET("/api/v1/custom-exercises/");
      if (!data) throw new CustomExerciseRefused(response.status);
      return data.items;
    },
    retry: false,
    // Gardés hors ligne : choisir son exercice en salle sans réseau (ADR 0015).
    gcTime: OFFLINE_MAX_AGE,
  });
}

export interface CustomExerciseValues {
  id?: string;
  name: string;
  kind: ExerciseKind;
  category: Schemas["CustomExerciseIn"]["category"];
  muscleIds: number[];
  equipmentIds: number[];
  /** Archivé : absent des choix, gardé dans l'historique. */
  isActive?: boolean;
}

function codesOf(body: unknown): string[] {
  if (typeof body !== "object" || body === null || !("errors" in body)) return [];
  const { errors } = body;
  if (!Array.isArray(errors)) return [];
  return errors.flatMap((error: unknown) =>
    typeof error === "object" && error !== null && "type" in error && typeof error.type === "string"
      ? [error.type]
      : [],
  );
}

/** Crée ou modifie un exercice perso (`PUT` idempotent), réseau exigé (pas de file). */
export function useSaveCustomExercise() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id = newId(), ...values }: CustomExerciseValues) => {
      const { data, error, response } = await fetchClient.PUT(
        "/api/v1/custom-exercises/{exercise_id}/",
        {
          params: { path: { exercise_id: id } },
          body: {
            name: values.name,
            kind: values.kind,
            category: values.category,
            muscle_ids: values.muscleIds,
            equipment_ids: values.equipmentIds,
            is_active: values.isActive ?? true,
          },
        },
      );
      if (!data) throw new CustomExerciseRefused(response.status, codesOf(error));
      return data;
    },
    onSuccess: (saved) => {
      // Fiche relue : nom, type et archivage à jour.
      queryClient.setQueryData(["exercise", saved.id], saved);
      return queryClient.invalidateQueries({ queryKey: CUSTOM_EXERCISES_KEY });
    },
  });
}

/** Supprime un exercice perso jamais utilisé ; utilisé : 409 (à archiver plutôt). */
export function useDeleteCustomExercise() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { response } = await fetchClient.DELETE("/api/v1/custom-exercises/{exercise_id}/", {
        params: { path: { exercise_id: id } },
      });
      if (response.status !== 204) throw new CustomExerciseRefused(response.status);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CUSTOM_EXERCISES_KEY }),
  });
}
