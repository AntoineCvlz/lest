"use client";

import { useState } from "react";

import { TextLink } from "@/features/auth/text-link";
import { Button } from "@/shared/ui/button";

import { type LibraryRoutine, useRoutineLibrary, useSaveLibraryRoutine } from "./use-programs";

export const LIBRARY_UNAVAILABLE = "Programmes indisponibles. Réessayez dans un instant.";
export const NOT_ADDED =
  "Programme non ajouté. Vérifiez le réseau, ou le plafond de 30 dossiers, et réessayez.";

function plural(count: number, one: string, many: string): string {
  return `${String(count)} ${count > 1 ? many : one}`;
}

function RoutineCard({ routine }: { routine: LibraryRoutine }) {
  const save = useSaveLibraryRoutine();
  const [added, setAdded] = useState<string | null>(null);
  const headingId = `programme-${routine.key}`;
  const exercises = routine.days.reduce((count, day) => count + day.exercises.length, 0);

  return (
    <article
      aria-labelledby={headingId}
      className="bg-surface flex flex-col gap-3 rounded-[14px] p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="type-title text-[22px] font-extrabold">
          {routine.name}
        </h2>
        <p className="text-ink-muted text-sm">
          {`${routine.level}, ${plural(routine.days_per_week, "séance", "séances")} par semaine, ${plural(routine.days.length, "routine", "routines")}, ${plural(exercises, "exercice", "exercices")}`}
        </p>
      </div>
      <p>{routine.description}</p>
      <details className="group">
        <summary className="rounded-control border-line flex min-h-11 cursor-pointer list-none items-center justify-between border px-4 font-semibold [&::-webkit-details-marker]:hidden">
          Voir les routines
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="size-4 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
          >
            <path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        </summary>
        <div className="flex flex-col gap-4 pt-3">
          {routine.days.map((day) => (
            <section key={day.name} aria-label={day.name} className="flex flex-col gap-1">
              <h3 className="font-bold">{day.name}</h3>
              <ul className="flex flex-col gap-0.5">
                {day.exercises.map((exercise) => (
                  <li key={exercise.exercise_id} className="flex justify-between gap-3">
                    <span lang={exercise.name_language}>{exercise.name}</span>
                    <span className="text-ink-muted shrink-0 tabular-nums">
                      {`${String(exercise.sets)} × ${String(exercise.reps)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </details>
      <Button
        // Une seule action principale par écran (design system) : une carte n'en a pas.
        disabled={save.isPending}
        onClick={() => {
          save.mutate(
            { key: routine.key },
            {
              onSuccess: (program) => {
                setAdded(program.id);
              },
            },
          );
        }}
      >
        {save.isPending ? "Ajout…" : added ? "Ajouter encore" : "Ajouter à mes programmes"}
      </Button>
      <p role="status" className="font-semibold empty:hidden">
        {added ? `« ${routine.name} » ajouté à vos programmes.` : ""}
      </p>
      {added && (
        <TextLink href={`/seance/programmes/${added}`} className="self-start">
          {`Ouvrir « ${routine.name} »`}
        </TextLink>
      )}
      <div role="alert" className="empty:hidden">
        {save.isError && (
          <p className="rounded-control border-danger text-danger border p-4 font-semibold">
            {NOT_ADDED}
          </p>
        )}
      </div>
    </article>
  );
}

/**
 * « Explorer » (écrans de Hevy) : programmes prêts à l'emploi, rédigés pour Lest, à recopier
 * dans ses dossiers puis à adapter (séries prévues sans charge : à trouver en séance).
 */
export function RoutineLibrary() {
  const library = useRoutineLibrary();

  if (library.isPending) {
    return (
      <p role="status" className="text-ink-muted">
        Chargement des programmes…
      </p>
    );
  }
  if (library.isError) {
    return (
      <p
        role="alert"
        className="rounded-control border-danger text-danger border p-4 font-semibold"
      >
        {LIBRARY_UNAVAILABLE}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {library.data.map((routine) => (
        <RoutineCard key={routine.key} routine={routine} />
      ))}
    </div>
  );
}
