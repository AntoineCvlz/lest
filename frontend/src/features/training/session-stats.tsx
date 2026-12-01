"use client";

import { useEffect, useState } from "react";

import type { Schemas } from "@/shared/api/client";
import type { UnitSystem } from "@/shared/lib/units";

import { weightText } from "./format";

type Workout = Schemas["WorkoutDetailOut"];

// Séries de travail et types dont la charge compte dans le volume (comme l'API, ADR 0017).
const WORKING = new Set(["normal", "drop", "failure"]);
const VOLUME_KINDS = new Set(["weight_reps", "weighted_reps"]);

/** Volume en kg des séries faites : Σ charge × reps, hors échauffement. */
export function sessionVolume(workout: Workout): number {
  return workout.exercises.reduce(
    (total, item) =>
      VOLUME_KINDS.has(item.exercise_kind)
        ? item.sets.reduce(
            (sum, one) =>
              WORKING.has(one.set_type) ? sum + (one.weight_kg ?? 0) * (one.reps ?? 0) : sum,
            total,
          )
        : total,
    0,
  );
}

/** Durée écoulée : « 12:05 », « 1:02:30 ». */
export function elapsedText(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours > 0
    ? `${String(hours)}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${String(minutes)}:${rest}`;
}

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, intervalMs);
    return () => {
      clearInterval(timer);
    };
  }, [intervalMs]);
  return now;
}

/**
 * Bandeau de la séance en cours : durée qui défile, volume et séries faites. Pas lu en direct
 * (une annonce par seconde couvrirait tout) : les lecteurs d'écran le lisent à la demande.
 */
export function SessionStats({ workout, system }: { workout: Workout; system: UnitSystem }) {
  const now = useNow(1000);
  const elapsed = Math.max(0, Math.floor((now - Date.parse(workout.started_at)) / 1000));
  const sets = workout.exercises.reduce((count, item) => count + item.sets.length, 0);
  const stats: [string, string][] = [
    ["Durée", elapsedText(elapsed)],
    ["Volume", weightText(sessionVolume(workout), system)],
    ["Séries", String(sets)],
  ];

  return (
    <dl className="border-line-subtle grid grid-cols-3 gap-2 border-b pb-3">
      {stats.map(([label, value]) => (
        <div key={label} className="flex min-w-0 flex-col">
          <dt className="text-ink-muted text-sm">{label}</dt>
          <dd className="type-value text-[19px] font-bold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
