"use client";

import { useEffect, useRef, useState } from "react";

import type { Schemas } from "@/shared/api/client";
import type { UnitSystem } from "@/shared/lib/units";
import { Button } from "@/shared/ui/button";
import { TextField } from "@/shared/ui/text-field";

import { weightText } from "./format";
import { elapsedText, sessionVolume } from "./session-stats";

type Workout = Schemas["WorkoutDetailOut"];

const MAX_NAME = 100;
const MAX_NOTE = 1000;
const DAY = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/** Bilan d'une séance terminée, montré après l'enregistrement. */
export interface WorkoutRecap {
  name: string;
  durationS: number;
  volumeKg: number;
  sets: number;
  records: number;
}

/** Nom proposé : celui de la routine suivie, sinon « Séance du lundi 3 novembre ». */
export function defaultName(workout: Workout): string {
  return workout.name || `Séance du ${DAY.format(new Date(workout.started_at))}`;
}

export function recapOf(workout: Workout, name: string, endedAt: number): WorkoutRecap {
  const sets = workout.exercises.flatMap((item) => item.sets);
  return {
    name,
    durationS: Math.max(0, Math.floor((endedAt - Date.parse(workout.started_at)) / 1000)),
    volumeKg: sessionVolume(workout),
    sets: sets.length,
    records: sets.reduce((count, one) => count + one.records.length, 0),
  };
}

function plural(count: number, one: string, many: string): string {
  return `${String(count)} ${count > 1 ? many : one}`;
}

/** « 1:05:00, 4 250 kg, 12 séries, 2 records ». */
export function recapText(recap: WorkoutRecap, system: UnitSystem): string {
  return [
    elapsedText(recap.durationS),
    weightText(recap.volumeKg, system),
    plural(recap.sets, "série", "séries"),
    recap.records > 0 ? plural(recap.records, "record", "records") : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Fin de séance (écrans de Hevy) : bilan provisoire, nom et description, puis enregistrement.
 * « Continuer la séance » revient à la saisie sans rien changer.
 */
export function FinishWorkout({
  workout,
  system,
  onFinish,
  onCancel,
}: {
  workout: Workout;
  system: UnitSystem;
  onFinish: (details: { name: string; note: string | null }) => void;
  onCancel: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [name, setName] = useState(() => defaultName(workout));
  const [note, setNote] = useState(workout.note ?? "");
  // Heure de l'appui sur « Terminer » : le bilan affiché ne bouge plus pendant la saisie.
  const [openedAt] = useState(() => Date.now());
  const recap = recapOf(workout, name, openedAt);

  // Le bouton « Terminer la séance » a disparu : le focus va au titre du formulaire.
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <section aria-labelledby="fin-de-seance" className="flex flex-col gap-5">
      <h2
        id="fin-de-seance"
        ref={heading}
        tabIndex={-1}
        className="type-title text-[22px] font-extrabold"
      >
        Terminer la séance
      </h2>
      <p className="text-ink-muted [font-variant-numeric:tabular-nums]">
        {recapText(recap, system)}
      </p>
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          onFinish({
            name: name.trim() === "" ? defaultName(workout) : name.trim(),
            note: note.trim() === "" ? null : note.trim(),
          });
        }}
      >
        <TextField
          label="Nom de la séance"
          autoComplete="off"
          maxLength={MAX_NAME}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
        <div className="flex flex-col gap-2">
          <label htmlFor="description-seance" className="font-semibold">
            Description
          </label>
          <textarea
            id="description-seance"
            rows={3}
            maxLength={MAX_NOTE}
            value={note}
            placeholder="Sensations, contexte…"
            className="rounded-control border-line bg-surface text-ink min-h-14 w-full border px-3 py-2"
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Button type="submit" variant="primary" size="lg">
            Enregistrer la séance
          </Button>
          <Button size="lg" onClick={onCancel}>
            Continuer la séance
          </Button>
        </div>
      </form>
    </section>
  );
}
