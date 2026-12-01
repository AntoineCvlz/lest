import { useInfiniteQuery, useMutation, useQuery, type QueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { useAccount } from "@/features/offline/account";
import {
  accountHeaders,
  assertStillQueued,
  isLastQueuedWrite,
  refetchAfterQueue,
  queuedWrite,
} from "@/features/offline/queue";
import { OFFLINE_MAX_AGE } from "@/features/offline/storage";
import { fetchClient, type Schemas } from "@/shared/api/client";

import { withPendingSets } from "./pending-sets";
import {
  ADD_EXERCISE,
  applyAddExercise,
  applyRemoveExercise,
  applyUpdateExercise,
  copiedExerciseId,
  FINISH_WORKOUT,
  pendingStart,
  REMOVE_EXERCISE,
  START_WORKOUT,
  startedWorkout,
  UPDATE_EXERCISE,
  withPendingWorkout,
  type AddExerciseVariables,
  type FinishWorkoutVariables,
  type RemoveExerciseVariables,
  type StartWorkoutVariables,
  type UpdateExerciseVariables,
} from "./pending-workouts";
import { WORKOUTS_KEY } from "./query-keys";

type WorkoutOut = Schemas["WorkoutOut"];
type WorkoutDetail = Schemas["WorkoutDetailOut"];

export const ONGOING_KEY = [...WORKOUTS_KEY, "ongoing"] as const;
const HISTORY_KEY = [...WORKOUTS_KEY, "history"] as const;
const HISTORY_PAGE_SIZE = 20;

export function workoutKey(id: string) {
  return [...WORKOUTS_KEY, id] as const;
}

/** Réponse inattendue de l'API : le message ne reprend aucune donnée saisie. */
export class WorkoutRequestFailed extends Error {
  constructor(readonly status: number) {
    super(`Séance : réponse ${String(status)}`);
  }
}

/** Séance commencée et pas terminée (la plus récente), ou `null`. */
export function useOngoingWorkout() {
  return useQuery({
    queryKey: ONGOING_KEY,
    queryFn: async ({ client }): Promise<WorkoutOut | null> => {
      const { data, response } = await fetchClient.GET("/api/v1/workouts/", {
        params: { query: { ongoing: true, limit: 1 } },
      });
      if (!data) throw new WorkoutRequestFailed(response.status);
      // Séance démarrée ou terminée hors ligne, pas encore envoyée (ADR 0015).
      return withPendingWorkout(client, data.items[0] ?? null);
    },
    retry: false,
    // Gardée hors ligne : pas oubliée avant la copie (ADR 0015).
    gcTime: OFFLINE_MAX_AGE,
  });
}

/** Séances terminées, les plus récentes d'abord, résumées, page par page. */
export function useWorkoutHistory() {
  return useInfiniteQuery({
    queryKey: HISTORY_KEY,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<Schemas["WorkoutPageOut"]> => {
      const { data, response } = await fetchClient.GET("/api/v1/workouts/", {
        params: { query: { ongoing: false, cursor: pageParam, limit: HISTORY_PAGE_SIZE } },
      });
      if (!data) throw new WorkoutRequestFailed(response.status);
      return data;
    },
    getNextPageParam: (page) => page.next_cursor,
    retry: false,
  });
}

/** Séance complète : exercices et séries. */
export function useWorkout(id: string | undefined) {
  return useQuery({
    queryKey: workoutKey(id ?? ""),
    queryFn: async ({ client }): Promise<WorkoutDetail> => {
      const { data, response } = await fetchClient.GET("/api/v1/workouts/{workout_id}/", {
        params: { path: { workout_id: id ?? "" } },
      });
      // Séance démarrée hors ligne, pas encore créée par l'API : celle de la file.
      const workout =
        data ?? (response.status === 404 ? pendingStart(client, id ?? "") : undefined);
      if (!workout) throw new WorkoutRequestFailed(response.status);
      // Exercices et séries saisis hors ligne pas encore envoyés : toujours affichés (ADR 0015).
      return withPendingSets(client, workout);
    },
    enabled: id !== undefined,
    retry: false,
    gcTime: OFFLINE_MAX_AGE,
  });
}

/** Identifiant généré par le client (UUID v4) : l'écriture peut être rejouée (ADR 0003). */
export function newId(): string {
  return crypto.randomUUID();
}

export const START_REFUSED = "Séance refusée par le serveur : elle n’a pas été enregistrée.";
export const ADD_REFUSED = "Exercice refusé par le serveur : il n’a pas été ajouté.";
export const FINISH_REFUSED = "Fin de séance refusée par le serveur : la séance reste en cours.";
export const UPDATE_REFUSED = "Modification d’exercice refusée par le serveur : elle est annulée.";
export const REMOVE_REFUSED = "Retrait d’exercice refusé par le serveur : l’exercice reste.";

/** Montre tout de suite une saisie dans la séance en cache. */
export async function showInWorkout(
  queryClient: QueryClient,
  workoutId: string,
  change: (workout: WorkoutDetail) => WorkoutDetail,
): Promise<void> {
  const key = workoutKey(workoutId);
  await queryClient.cancelQueries({ queryKey: key });
  queryClient.setQueryData<WorkoutDetail>(key, (workout) => workout && change(workout));
}

/**
 * Relit la séance une fois la file vide : records recalculés par l'API, et saisie refusée
 * retirée de l'affichage (l'état du serveur fait foi). Pas attendue : la saisie doit être
 * terminée quand la lecture réapplique celles qui restent en file (`withPendingSets`).
 */
export function refreshWorkout(queryClient: QueryClient, workoutId: string): void {
  if (!isLastQueuedWrite(queryClient)) return;
  void refetchAfterQueue(queryClient, { queryKey: ONGOING_KEY, exact: true });
  void refetchAfterQueue(queryClient, { queryKey: workoutKey(workoutId) });
}

async function putWorkout(
  account: string | null,
  workout: WorkoutOut,
  details?: FinishWorkoutVariables["details"],
  copyOf?: string,
): Promise<WorkoutOut> {
  const { data, response } = await fetchClient.PUT("/api/v1/workouts/{workout_id}/", {
    params: { path: { workout_id: workout.id } },
    headers: accountHeaders(account),
    body: {
      started_at: workout.started_at,
      ended_at: workout.ended_at,
      // Lue par l'API à la création seulement : ses exercices et cibles sont alors recopiés.
      ...(workout.program_day_id && { program_day_id: workout.program_day_id }),
      ...(copyOf && { copy_of_workout_id: copyOf }),
      ...details,
    },
  });
  if (!data) throw new WorkoutRequestFailed(response.status);
  return data;
}

/**
 * Démarrer, compléter et terminer une séance en file d'attente (ADR 0015), comme les séries :
 * affiché tout de suite, envoyé dans l'ordre de saisie (`PUT` idempotents, ADR 0003).
 */
export function registerWorkoutWrites(queryClient: QueryClient): void {
  queryClient.setMutationDefaults<WorkoutOut, Error, StartWorkoutVariables>(START_WORKOUT, {
    ...queuedWrite(START_REFUSED),
    mutationFn: async (variables) => {
      assertStillQueued(queryClient, variables);
      return putWorkout(variables.account, variables.workout, undefined, variables.copyOf);
    },
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: ONGOING_KEY, exact: true });
      queryClient.setQueryData(workoutKey(variables.workout.id), startedWorkout(variables));
      queryClient.setQueryData(ONGOING_KEY, variables.workout);
    },
    onSettled: (_data, _error, { workout }) => {
      refreshWorkout(queryClient, workout.id);
    },
  });
  queryClient.setMutationDefaults<unknown, Error, AddExerciseVariables>(ADD_EXERCISE, {
    ...queuedWrite(ADD_REFUSED),
    mutationFn: async (variables) => {
      assertStillQueued(queryClient, variables);
      const { account, item } = variables;
      const { data, response } = await fetchClient.PUT(
        "/api/v1/workout-exercises/{workout_exercise_id}/",
        {
          params: { path: { workout_exercise_id: item.id } },
          headers: accountHeaders(account),
          body: {
            workout_id: item.workout_id,
            exercise_id: item.exercise_id,
            position: item.position,
          },
        },
      );
      if (!data) throw new WorkoutRequestFailed(response.status);
      return data;
    },
    onMutate: (variables) =>
      showInWorkout(queryClient, variables.item.workout_id, (workout) =>
        applyAddExercise(workout, variables),
      ),
    onSettled: (_data, _error, { item }) => {
      refreshWorkout(queryClient, item.workout_id);
    },
  });
  queryClient.setMutationDefaults<unknown, Error, UpdateExerciseVariables>(UPDATE_EXERCISE, {
    ...queuedWrite(UPDATE_REFUSED),
    mutationFn: async (variables) => {
      assertStillQueued(queryClient, variables);
      const { account, item } = variables;
      const { data, response } = await fetchClient.PUT(
        "/api/v1/workout-exercises/{workout_exercise_id}/",
        {
          params: { path: { workout_exercise_id: item.id } },
          headers: accountHeaders(account),
          body: {
            workout_id: item.workout_id,
            exercise_id: item.exercise_id,
            position: item.position,
            rest_seconds: item.rest_seconds,
            superset: item.superset,
            note: item.note,
          },
        },
      );
      if (!data) throw new WorkoutRequestFailed(response.status);
      return data;
    },
    onMutate: (variables) =>
      showInWorkout(queryClient, variables.item.workout_id, (workout) =>
        applyUpdateExercise(workout, variables),
      ),
    onSettled: (_data, _error, { item }) => {
      refreshWorkout(queryClient, item.workout_id);
    },
  });
  queryClient.setMutationDefaults<unknown, Error, RemoveExerciseVariables>(REMOVE_EXERCISE, {
    ...queuedWrite(REMOVE_REFUSED),
    mutationFn: async (variables) => {
      assertStillQueued(queryClient, variables);
      const { response } = await fetchClient.DELETE(
        "/api/v1/workout-exercises/{workout_exercise_id}/",
        {
          params: { path: { workout_exercise_id: variables.itemId } },
          headers: accountHeaders(variables.account),
        },
      );
      if (response.status !== 204) throw new WorkoutRequestFailed(response.status);
      return null;
    },
    onMutate: (variables) =>
      showInWorkout(queryClient, variables.workoutId, (workout) =>
        applyRemoveExercise(workout, variables),
      ),
    onSettled: (_data, _error, { workoutId }) => {
      refreshWorkout(queryClient, workoutId);
    },
  });
  queryClient.setMutationDefaults<WorkoutOut, Error, FinishWorkoutVariables>(FINISH_WORKOUT, {
    ...queuedWrite(FINISH_REFUSED),
    mutationFn: async (variables) => {
      assertStillQueued(queryClient, variables);
      return putWorkout(variables.account, variables.workout, variables.details);
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ONGOING_KEY, exact: true });
      queryClient.setQueryData(ONGOING_KEY, null);
    },
    onSettled: (_data, _error, { workout }) => {
      refreshWorkout(queryClient, workout.id);
      // La séance terminée rejoint l'historique, même lu pendant l'envoi.
      if (isLastQueuedWrite(queryClient)) {
        void refetchAfterQueue(queryClient, { queryKey: HISTORY_KEY });
      }
    },
  });
}

/**
 * Démarre une séance, vide ou depuis une séance type dont l'API recopie les exercices et leurs
 * cibles. Les identifiants des lignes recopiées sont calculés comme l'API : une séance démarrée
 * hors ligne reçoit tout de suite ses séries.
 */
export function useStartWorkout() {
  const account = useAccount();
  const mutation = useMutation<WorkoutOut, Error, StartWorkoutVariables>({
    mutationKey: START_WORKOUT,
  });
  return {
    ...mutation,
    mutate: async (day?: Schemas["ProgramDayDetailOut"], copyOf?: WorkoutDetail): Promise<void> => {
      const workout: WorkoutOut = {
        id: newId(),
        started_at: new Date().toISOString(),
        ended_at: null,
        program_day_id: day?.id ?? null,
        // Nom de la séance type ou de la séance copiée, comme l'API à la création (ADR 0017).
        name: day?.name ?? copyOf?.name ?? "",
        note: null,
        avg_heart_rate: null,
        feeling: null,
      };
      const exercises = await Promise.all(
        (day?.exercises ?? []).map(async (planned) => ({
          id: await copiedExerciseId(workout.id, planned.id),
          workout_id: workout.id,
          exercise_id: planned.exercise_id,
          exercise_name: planned.exercise_name,
          exercise_name_language: planned.exercise_name_language,
          exercise_category: planned.exercise_category,
          exercise_kind: planned.exercise_kind,
          exercise_image: planned.exercise_image,
          // Recopiés comme le fait l'API à la création de la séance (ADR 0017).
          rest_seconds: planned.rest_seconds,
          superset: planned.superset,
          note: planned.note,
          position: planned.position,
          target_sets: planned.target_sets,
          target_reps: planned.target_reps,
          planned_sets: planned.sets.map(
            ({ set_type, weight_kg, reps, duration_s, distance_m }) => ({
              set_type,
              weight_kg,
              reps,
              duration_s,
              distance_m,
            }),
          ),
          sets: [],
        })),
      );
      const copied = await Promise.all(
        (copyOf?.exercises ?? []).map(async (item) => {
          // Séries faites devenues prévues, comme l'API (`_copied_from_workout`).
          const done = item.sets.toSorted((a, b) => a.position - b.position);
          const working = done.filter((one) => one.set_type !== "warmup");
          const reps = working.find((one) => one.reps !== null)?.reps ?? null;
          return {
            ...item,
            id: await copiedExerciseId(workout.id, item.id),
            workout_id: workout.id,
            planned_sets:
              done.length > 0
                ? done.map(({ set_type, weight_kg, reps, duration_s, distance_m }) => ({
                    set_type,
                    weight_kg,
                    reps,
                    duration_s,
                    distance_m,
                  }))
                : item.planned_sets,
            target_sets: working.length > 0 && reps !== null ? working.length : null,
            target_reps: working.length > 0 ? reps : null,
            sets: [],
          };
        }),
      );
      mutation.mutate({
        account,
        workout,
        exercises: [...exercises, ...copied],
        ...(copyOf && { copyOf: copyOf.id }),
      });
    },
  };
}

/** Ajoute un exercice à la séance, en file ; renvoie l'identifiant de la ligne ajoutée. */
export function useAddExercise(workout: WorkoutDetail | undefined) {
  const account = useAccount();
  const mutation = useMutation<unknown, Error, AddExerciseVariables>({ mutationKey: ADD_EXERCISE });
  return {
    ...mutation,
    mutate: (exercise: Schemas["ExerciseOut"]): string | undefined => {
      if (!workout) return undefined;
      const position = Math.max(-1, ...workout.exercises.map((item) => item.position)) + 1;
      const item: Schemas["WorkoutExerciseDetailOut"] = {
        id: newId(),
        workout_id: workout.id,
        exercise_id: exercise.id,
        exercise_name: exercise.name,
        exercise_name_language: exercise.name_language,
        exercise_category: exercise.category,
        exercise_kind: exercise.kind,
        exercise_image: exercise.image,
        rest_seconds: null,
        superset: null,
        note: null,
        planned_sets: [],
        position,
        target_sets: null,
        target_reps: null,
        sets: [],
      };
      mutation.mutate({ account, item });
      return item.id;
    },
  };
}

/** Termine la séance, en file : elle quitte l'écran tout de suite. */
export function useFinishWorkout() {
  const account = useAccount();
  const mutation = useMutation<WorkoutOut, Error, FinishWorkoutVariables>({
    mutationKey: FINISH_WORKOUT,
  });
  return {
    ...mutation,
    mutate: (workout: WorkoutOut, details?: FinishWorkoutVariables["details"]) => {
      mutation.mutate({
        account,
        workout: { ...workout, ...details, ended_at: new Date().toISOString() },
        details,
      });
    },
  };
}

/**
 * Modifie des exercices de la séance, en file (ADR 0015) : chaque ligne est envoyée complète.
 * Plusieurs à la fois pour un déplacement (deux places échangées) ou un superset.
 */
export function useUpdateExercises() {
  const account = useAccount();
  const mutation = useMutation<unknown, Error, UpdateExerciseVariables>({
    mutationKey: UPDATE_EXERCISE,
  });
  // Dernière ligne envoyée par exercice : deux changements rapprochés (note quittée en
  // choisissant un repos) partent du même affichage, le second ne doit pas effacer le premier.
  const sent = useRef(new Map<string, Schemas["WorkoutExerciseDetailOut"]>());
  return {
    ...mutation,
    mutate: (...items: Schemas["WorkoutExerciseDetailOut"][]) => {
      for (const item of items) {
        sent.current.set(item.id, item);
        mutation.mutate({ account, item });
      }
    },
    /** Change quelques champs d'un exercice, sur la dernière version envoyée. */
    patch: (
      item: Schemas["WorkoutExerciseDetailOut"],
      change: Partial<Schemas["WorkoutExerciseDetailOut"]>,
    ) => {
      const latest = { ...(sent.current.get(item.id) ?? item), sets: item.sets, ...change };
      sent.current.set(item.id, latest);
      mutation.mutate({ account, item: latest });
    },
  };
}

/** Retire un exercice et ses séries de la séance, en file. */
export function useRemoveExercise() {
  const account = useAccount();
  const mutation = useMutation<unknown, Error, RemoveExerciseVariables>({
    mutationKey: REMOVE_EXERCISE,
  });
  return {
    ...mutation,
    mutate: (item: Schemas["WorkoutExerciseDetailOut"]) => {
      mutation.mutate({ account, workoutId: item.workout_id, itemId: item.id });
    },
  };
}
