"use client";

import { onlineManager } from "@tanstack/react-query";
import { useState } from "react";

import { TextLink } from "@/features/auth/text-link";
import { PendingWrites } from "@/features/offline/pending-writes";
import { useProfile } from "@/features/profile/use-profile";
import type { Schemas } from "@/shared/api/client";
import { useWakeLock } from "@/shared/lib/use-wake-lock";
import { Button } from "@/shared/ui/button";

import { ExerciseCard } from "./exercise-card";
import { ExerciseLibrary } from "./exercise-library";
import { RestNotificationToggle, RestTimer } from "./rest-timer";
import { RoutineUpdate } from "./routine-update";
import { usePrograms } from "./use-programs";
import { useRestTimer } from "./use-rest-timer";
import { WorkoutHistory } from "./workout-history";
import {
  useAddExercise,
  useFinishWorkout,
  useOngoingWorkout,
  useStartWorkout,
  useWorkout,
} from "./use-workout";

export const WORKOUT_UNAVAILABLE = "Séance indisponible. Réessayez dans un instant.";
export const FINISHED = "Séance terminée et enregistrée.";
export const FINISHED_OFFLINE = "Séance terminée sur cet appareil, envoi au retour du réseau.";

const TIME = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

function Alert({ children }: { children: string }) {
  return (
    <p className="rounded-control border-danger text-danger border p-4 font-semibold">{children}</p>
  );
}

function OngoingWorkout({
  ongoing,
  onFinished,
}: {
  ongoing: Schemas["WorkoutOut"];
  /** `online` : envoyée tout de suite, ou gardée sur l'appareil. */
  onFinished: (online: boolean, workout: Schemas["WorkoutOut"]) => void;
}) {
  const workout = useWorkout(ongoing.id);
  const add = useAddExercise(workout.data);
  const finish = useFinishWorkout();
  const [picking, setPicking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // Annonce de la dernière saisie (série validée, record, refus d'un champ).
  const [announce, setAnnounce] = useState("");
  const profile = useProfile();
  // Un seul repos pour la séance : il continue d'un exercice à l'autre.
  const timer = useRestTimer();
  // Écran allumé pendant toute la séance (CLAUDE.md, usage en salle).
  useWakeLock(true);
  const system = profile.data?.unit_system ?? "metric";
  const exercises = workout.data?.exercises ?? [];

  if (picking) {
    return (
      <section aria-labelledby="ajout" className="flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <h2 id="ajout" className="text-xl font-bold">
            Ajouter un exercice
          </h2>
          <Button
            variant="ghost"
            onClick={() => {
              setPicking(false);
            }}
          >
            Annuler
          </Button>
        </div>
        <ExerciseLibrary
          onSelect={(exercise) => {
            // En file (ADR 0015) : la carte de l'exercice s'ajoute tout de suite.
            add.mutate(exercise);
            setPicking(false);
          }}
        />
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-ink-muted">Commencée à {TIME.format(new Date(ongoing.started_at))}</p>
      {timer.remaining !== null && <RestNotificationToggle />}
      <p role="status" className="text-ink-muted empty:hidden">
        {workout.isPending ? "Chargement de la séance…" : ""}
      </p>
      <div role="alert" className="empty:hidden">
        {/* Hors ligne, la copie gardée reste affichée (ADR 0015). */}
        {workout.isError && !workout.data && <Alert>{WORKOUT_UNAVAILABLE}</Alert>}
      </div>
      {workout.data &&
        (exercises.length === 0 ? (
          <p>Ajoutez un premier exercice pour commencer.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {exercises.map((item) => (
              <ExerciseCard
                key={item.id}
                workoutId={ongoing.id}
                item={item}
                system={system}
                timer={timer}
                onAnnounce={setAnnounce}
              />
            ))}
          </div>
        ))}
      <Button
        size="lg"
        block
        disabled={!workout.isSuccess}
        onClick={() => {
          setPicking(true);
        }}
      >
        Ajouter un exercice
      </Button>
      {confirming ? (
        <div className="flex flex-col gap-3">
          <p className="font-semibold">Terminer la séance maintenant ?</p>
          <div className="grid grid-cols-2 gap-3">
            <Button
              onClick={() => {
                setConfirming(false);
              }}
            >
              Continuer
            </Button>
            <Button
              onClick={() => {
                finish.mutate(ongoing);
                onFinished(onlineManager.isOnline(), ongoing);
              }}
            >
              Terminer
            </Button>
          </div>
        </div>
      ) : (
        <Button
          block
          onClick={() => {
            setConfirming(true);
          }}
        >
          Terminer la séance
        </Button>
      )}
      {/* Dans la zone du pouce, au-dessus des onglets : repos et dernière saisie. */}
      <div className="bg-ground sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] flex flex-col gap-2 py-2 empty:hidden">
        <p role="status" className="font-semibold empty:hidden">
          {announce}
        </p>
        <RestTimer timer={timer} />
      </div>
    </div>
  );
}

/** Un bouton par séance type des programmes : la séance démarre avec ses exercices. */
function ProgramStarts({ onStart }: { onStart: (day: Schemas["ProgramDayDetailOut"]) => void }) {
  const programs = usePrograms();
  const withDays = (programs.data ?? []).filter((program) => program.days.length > 0);

  return (
    <section aria-labelledby="depuis-un-programme" className="flex flex-col gap-3">
      <h2 id="depuis-un-programme" className="text-xl font-bold">
        Depuis un programme
      </h2>
      {programs.isSuccess && withDays.length === 0 && (
        <p className="text-ink-muted">
          Aucune séance type pour l’instant : créez un programme pour démarrer en un appui.
        </p>
      )}
      {withDays.map((program) => (
        <div key={program.id} className="flex flex-col gap-2">
          <p className="text-ink-muted text-sm">{program.name}</p>
          <div className="flex flex-wrap gap-2">
            {program.days.map((day) => (
              <Button
                key={day.id}
                aria-label={`Démarrer ${day.name} (${program.name})`}
                onClick={() => {
                  onStart(day);
                }}
              >
                {day.name}
              </Button>
            ))}
          </div>
        </div>
      ))}
      <TextLink href="/seance/programmes" className="self-start">
        Mes programmes
      </TextLink>
      <TextLink href="/exercices" className="self-start">
        Catalogue des exercices
      </TextLink>
    </section>
  );
}

/** Séance du jour : la démarrer, y ajouter des exercices, la terminer. */
export function WorkoutSession() {
  return (
    <>
      <PendingWrites />
      <SessionScreen />
    </>
  );
}

function SessionScreen() {
  const ongoing = useOngoingWorkout();
  const profile = useProfile();
  const start = useStartWorkout();
  // Séance terminée : texte annoncé (envoyée, ou gardée sur l'appareil).
  const [finished, setFinished] = useState("");
  // Séance terminée suivie d'une routine : proposer de la mettre à jour.
  const [routine, setRoutine] = useState<{ workoutId: string; name: string } | null>(null);

  if (ongoing.isPending) {
    return (
      <p role="status" className="text-ink-muted">
        Recherche d’une séance en cours…
      </p>
    );
  }
  if (ongoing.isError && ongoing.data === undefined) {
    return (
      <div className="flex flex-col gap-4">
        <div role="alert">
          <Alert>{WORKOUT_UNAVAILABLE}</Alert>
        </div>
        <Button
          onClick={() => {
            void ongoing.refetch();
          }}
        >
          Réessayer
        </Button>
      </div>
    );
  }
  if (ongoing.data) {
    return (
      <OngoingWorkout
        ongoing={ongoing.data}
        onFinished={(online, workout) => {
          setFinished(online ? FINISHED : FINISHED_OFFLINE);
          setRoutine(workout.program_day_id ? { workoutId: workout.id, name: workout.name } : null);
        }}
      />
    );
  }
  // Démarrage en file (ADR 0015) : la séance s'affiche tout de suite, réseau ou non. Les refus
  // du serveur sont annoncés par `PendingWrites`.
  return (
    <div className="flex flex-col gap-6">
      <p role="status" className="empty:hidden">
        {finished}
      </p>
      {routine && <RoutineUpdate workoutId={routine.workoutId} routineName={routine.name} />}
      <p className="text-ink-muted">Aucune séance en cours.</p>
      <Button
        variant="primary"
        size="lg"
        block
        onClick={() => {
          setFinished("");
          setRoutine(null);
          void start.mutate();
        }}
      >
        Démarrer une séance
      </Button>
      <ProgramStarts
        onStart={(day) => {
          setFinished("");
          setRoutine(null);
          void start.mutate(day);
        }}
      />
      <WorkoutHistory system={profile.data?.unit_system ?? "metric"} />
    </div>
  );
}
