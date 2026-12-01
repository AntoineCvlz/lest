import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { OFFLINE_MAX_AGE } from "@/features/offline/storage";
import { fetchClient, type Schemas } from "@/shared/api/client";

import { PROGRAMS_KEY } from "./query-keys";
import { newId, WorkoutRequestFailed } from "./use-workout";

type Program = Schemas["ProgramDetailOut"];

/** Programmes du compte, avec séances types et exercices (peu nombreux, plafonnés). */
export function usePrograms() {
  return useQuery({
    queryKey: PROGRAMS_KEY,
    queryFn: async (): Promise<Program[]> => {
      const { data, response } = await fetchClient.GET("/api/v1/programs/");
      if (!data) throw new WorkoutRequestFailed(response.status);
      return data;
    },
    retry: false,
    // Gardés hors ligne : démarrer une séance type en salle sans réseau (ADR 0015).
    gcTime: OFFLINE_MAX_AGE,
  });
}

/** Un programme, lu dans la liste (une seule requête pour la liste et le détail). */
export function useProgram(id: string) {
  const programs = usePrograms();
  return { ...programs, program: programs.data?.find((one) => one.id === id) ?? null };
}

/** Toute écriture de programme relit la liste : cibles, ordre et noms restent à jour. */
function useProgramWrite<Variables, Result>(write: (variables: Variables) => Promise<Result>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PROGRAMS_KEY }),
  });
}

async function expect<T>(request: Promise<{ data?: T; response: Response }>): Promise<T> {
  const { data, response } = await request;
  if (data === undefined) throw new WorkoutRequestFailed(response.status);
  return data;
}

async function expectDeleted(request: Promise<{ response: Response }>): Promise<void> {
  const { response } = await request;
  if (response.status !== 204) throw new WorkoutRequestFailed(response.status);
}

export function useSaveProgram() {
  return useProgramWrite(({ id = newId(), name }: { id?: string; name: string }) =>
    expect(
      fetchClient.PUT("/api/v1/programs/{program_id}/", {
        params: { path: { program_id: id } },
        body: { name },
      }),
    ),
  );
}

export function useDeleteProgram() {
  return useProgramWrite((id: string) =>
    expectDeleted(
      fetchClient.DELETE("/api/v1/programs/{program_id}/", {
        params: { path: { program_id: id } },
      }),
    ),
  );
}

export function useSaveDay() {
  return useProgramWrite(
    ({
      id = newId(),
      programId,
      name,
      position,
    }: {
      id?: string;
      programId: string;
      name: string;
      position: number;
    }) =>
      expect(
        fetchClient.PUT("/api/v1/program-days/{day_id}/", {
          params: { path: { day_id: id } },
          body: { program_id: programId, name, position },
        }),
      ),
  );
}

export function useDeleteDay() {
  return useProgramWrite((id: string) =>
    expectDeleted(
      fetchClient.DELETE("/api/v1/program-days/{day_id}/", { params: { path: { day_id: id } } }),
    ),
  );
}

export interface PlannedExercise {
  id?: string;
  dayId: string;
  exerciseId: string;
  position: number;
  /** Absents : gardés ; `null` : effacés (ADR 0017). */
  restSeconds?: number | null;
  note?: string | null;
}

export function useSavePlannedExercise() {
  return useProgramWrite(({ id = newId(), ...planned }: PlannedExercise) =>
    expect(
      fetchClient.PUT("/api/v1/program-exercises/{program_exercise_id}/", {
        params: { path: { program_exercise_id: id } },
        body: {
          day_id: planned.dayId,
          exercise_id: planned.exerciseId,
          position: planned.position,
          ...(planned.restSeconds !== undefined && { rest_seconds: planned.restSeconds }),
          ...(planned.note !== undefined && { note: planned.note }),
        },
      }),
    ),
  );
}

export function useDeletePlannedExercise() {
  return useProgramWrite((id: string) =>
    expectDeleted(
      fetchClient.DELETE("/api/v1/program-exercises/{program_exercise_id}/", {
        params: { path: { program_exercise_id: id } },
      }),
    ),
  );
}

export interface PlannedSet {
  id?: string;
  plannedExerciseId: string;
  position: number;
  setType: Schemas["ProgramSetOut"]["set_type"];
  /** Colonnes du type de l'exercice ; `null` : à trouver en séance. */
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
}

/** Série prévue d'un exercice de routine : créée ou remplacée (`PUT` idempotent). */
export function useSavePlannedSet() {
  return useProgramWrite(({ id = newId(), ...planned }: PlannedSet) =>
    expect(
      fetchClient.PUT("/api/v1/program-sets/{set_id}/", {
        params: { path: { set_id: id } },
        body: {
          program_exercise_id: planned.plannedExerciseId,
          position: planned.position,
          set_type: planned.setType,
          weight_kg: planned.weightKg === null ? null : planned.weightKg.toFixed(2),
          reps: planned.reps,
          duration_s: planned.durationS,
          distance_m: planned.distanceM === null ? null : planned.distanceM.toFixed(1),
        },
      }),
    ),
  );
}

export function useDeletePlannedSet() {
  return useProgramWrite((id: string) =>
    expectDeleted(
      fetchClient.DELETE("/api/v1/program-sets/{set_id}/", { params: { path: { set_id: id } } }),
    ),
  );
}

/** Position suivante dans une liste ordonnée (ajout à la fin). */
export function nextPosition(items: readonly { position: number }[]): number {
  return Math.max(-1, ...items.map((item) => item.position)) + 1;
}

/** Séance faite hors routine, ou routine supprimée depuis (409 de l'API). */
export class NoRoutineError extends Error {
  constructor() {
    super("Séance sans routine");
  }
}

/**
 * « Mettre à jour la routine » (ADR 0017) : les séries faites remplacent les séries prévues de
 * la séance type suivie, les exercices ajoutés la rejoignent. Réseau exigé (les programmes ne
 * sont pas mis en file, ADR 0015) ; rejouable sans doublon.
 */
export function useUpdateRoutine() {
  return useProgramWrite(async (workoutId: string) => {
    const { data, response } = await fetchClient.POST(
      "/api/v1/workouts/{workout_id}/update-routine/",
      {
        params: { path: { workout_id: workoutId } },
      },
    );
    if (response.status === 409) throw new NoRoutineError();
    if (!data) throw new WorkoutRequestFailed(response.status);
    return data;
  });
}

/** « Enregistrer comme routine » : une nouvelle routine du dossier, tirée d'une séance passée. */
export function useSaveAsRoutine() {
  return useProgramWrite(
    ({
      workoutId,
      programId,
      dayId = newId(),
      name,
    }: {
      workoutId: string;
      programId: string;
      dayId?: string;
      name: string;
    }) =>
      expect(
        fetchClient.POST("/api/v1/workouts/{workout_id}/save-as-routine/", {
          params: { path: { workout_id: workoutId } },
          body: { program_id: programId, day_id: dayId, name },
        }),
      ),
  );
}

export type LibraryRoutine = Schemas["LibraryRoutineOut"];

/** Programmes prêts à l'emploi (« Explorer ») : contenu fixe, relu rarement. */
export function useRoutineLibrary() {
  return useQuery({
    queryKey: [...PROGRAMS_KEY, "library"],
    queryFn: async (): Promise<LibraryRoutine[]> => {
      const { data, response } = await fetchClient.GET("/api/v1/routine-library/");
      if (!data) throw new WorkoutRequestFailed(response.status);
      return data;
    },
    retry: false,
    staleTime: 60 * 60 * 1000,
  });
}

/** Recopie un programme de la bibliothèque dans un nouveau dossier (identifiant du client). */
export function useSaveLibraryRoutine() {
  return useProgramWrite(({ key, programId = newId() }: { key: string; programId?: string }) =>
    expect(
      fetchClient.POST("/api/v1/routine-library/{key}/save/", {
        params: { path: { key } },
        body: { program_id: programId },
      }),
    ),
  );
}
