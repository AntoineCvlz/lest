"use client";

import { useState } from "react";

import type { Schemas } from "@/shared/api/client";
import { formatNumber, parseDecimal } from "@/shared/lib/number";
import {
  displayToKilograms,
  distanceToMetres,
  kilogramsToDisplay,
  metresToDistance,
  type UnitSystem,
} from "@/shared/lib/units";
import { Button } from "@/shared/ui/button";
import { TextField } from "@/shared/ui/text-field";

import {
  type Column,
  COLUMNS,
  columnHeaders,
  type ExerciseKind,
  parseDuration,
} from "./set-columns";
import {
  type PlannedSet,
  useDeletePlannedExercise,
  useDeletePlannedSet,
  useSavePlannedExercise,
  useSavePlannedSet,
} from "./use-programs";

type Planned = Schemas["ProgramExerciseDetailOut"];
type ProgramSet = Schemas["ProgramSetOut"];
type SetType = ProgramSet["set_type"];

export const PLANNED_NOT_SAVED = "Modification non enregistrée. Réessayez dans un instant.";
const MIN_REST = 15;
const MAX_REST = 600;
const MAX_PLANNED_SETS = 20;

const TYPE_OPTIONS: readonly { value: SetType; label: string }[] = [
  { value: "normal", label: "Normale" },
  { value: "warmup", label: "Échauffement" },
  { value: "drop", label: "Dégressive" },
  { value: "failure", label: "Jusqu’à l’échec" },
];

/** Valeur affichée d'une colonne d'une série prévue ; vide : à trouver en séance. */
function cellText(one: ProgramSet, column: Column, kind: ExerciseKind, system: UnitSystem): string {
  switch (column) {
    case "weight":
      return one.weight_kg === null ? "" : formatNumber(kilogramsToDisplay(one.weight_kg, system));
    case "reps":
      return one.reps === null ? "" : String(one.reps);
    case "duration":
      if (one.duration_s === null) return "";
      return `${String(Math.floor(one.duration_s / 60))}:${String(one.duration_s % 60).padStart(2, "0")}`;
    case "distance":
      if (one.distance_m === null) return "";
      return formatNumber(
        kind === "weight_distance" ? one.distance_m : metresToDistance(one.distance_m, system),
      );
  }
}

/** Valeur saisie dans une colonne : `null` si vide, `undefined` si illisible. */
function readCell(
  text: string,
  column: Column,
  kind: ExerciseKind,
  system: UnitSystem,
): number | null | undefined {
  if (text.trim() === "") return null;
  if (column === "reps") {
    const reps = Number(text);
    return Number.isInteger(reps) && reps >= 0 && reps <= 1000 ? reps : undefined;
  }
  if (column === "duration") return parseDuration(text) ?? undefined;
  const value = parseDecimal(text);
  if (value === null) return undefined;
  if (column === "weight") return displayToKilograms(value, system);
  return kind === "weight_distance" ? value : distanceToMetres(value, system);
}

function valuesOf(
  one: ProgramSet,
): Pick<PlannedSet, "weightKg" | "reps" | "durationS" | "distanceM"> {
  return {
    weightKg: one.weight_kg,
    reps: one.reps,
    durationS: one.duration_s,
    distanceM: one.distance_m,
  };
}

const FIELD: Record<Column, keyof PlannedSet> = {
  weight: "weightKg",
  reps: "reps",
  duration: "durationS",
  distance: "distanceM",
};

/** « 4 séries » : le résumé d'un exercice de routine dans la liste. */
export function plannedSummary(sets: readonly ProgramSet[]): string {
  if (sets.length === 0) return "Aucune série prévue";
  return sets.length === 1 ? "1 série" : `${String(sets.length)} séries`;
}

/**
 * Séries prévues d'un exercice de routine (ADR 0017) : un tableau du type de l'exercice, une
 * case vide voulant dire « à trouver en séance ». Chaque champ est enregistré en le quittant ;
 * repos et note de l'exercice en dessous.
 */
export function PlannedSetsEditor({
  planned,
  system,
  onDone,
}: {
  planned: Planned;
  system: UnitSystem;
  onDone: () => void;
}) {
  const saveSet = useSavePlannedSet();
  const removeSet = useDeletePlannedSet();
  const saveExercise = useSavePlannedExercise();
  const removeExercise = useDeletePlannedExercise();
  const kind = planned.exercise_kind;
  const columns = COLUMNS[kind];
  const label = columnHeaders(kind, system);
  const sets = planned.sets.toSorted((a, b) => a.position - b.position);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [rest, setRest] = useState(
    planned.rest_seconds === null ? "" : String(planned.rest_seconds),
  );
  const [note, setNote] = useState(planned.note ?? "");
  const [restInvalid, setRestInvalid] = useState(false);
  const [message, setMessage] = useState("");
  const failed =
    saveSet.isError || removeSet.isError || saveExercise.isError || removeExercise.isError;

  function write(one: ProgramSet, change: Partial<PlannedSet>) {
    setMessage("");
    saveSet.mutate({
      id: one.id,
      plannedExerciseId: planned.id,
      position: one.position,
      setType: one.set_type,
      ...valuesOf(one),
      ...change,
    });
  }

  function addSet() {
    const last = sets.at(-1);
    saveSet.mutate(
      {
        plannedExerciseId: planned.id,
        position: Math.max(-1, ...sets.map((one) => one.position)) + 1,
        setType: last?.set_type === "warmup" ? "normal" : (last?.set_type ?? "normal"),
        weightKg: last?.weight_kg ?? null,
        reps: last?.reps ?? null,
        durationS: last?.duration_s ?? null,
        distanceM: last?.distance_m ?? null,
      },
      {
        onSuccess: () => {
          setMessage(`Série ${String(sets.length + 1)} ajoutée.`);
        },
      },
    );
  }

  return (
    <div className="flex flex-col gap-4 py-3">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">{`Séries prévues : ${planned.exercise_name}`}</caption>
        <thead className="text-ink-muted text-xs font-semibold">
          <tr>
            <th scope="col" className="w-36 pb-1 font-semibold">
              Type
            </th>
            {columns.map((column) => (
              <th key={column} scope="col" className="px-1 pb-1 text-center font-semibold">
                {label[column]}
              </th>
            ))}
            <th scope="col" className="w-12 pb-1">
              <span className="sr-only">Retirer</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {sets.map((one, index) => {
            const number = index + 1;
            return (
              <tr key={one.id}>
                <td className="py-1 pr-1">
                  <select
                    aria-label={`Type de la série ${String(number)}`}
                    value={one.set_type}
                    className="rounded-control bg-surface-raised text-ink min-h-12 w-full px-1 text-sm"
                    onChange={(event) => {
                      write(one, { setType: event.target.value as SetType });
                    }}
                  >
                    {TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </td>
                {columns.map((column) => {
                  const cellId = `${one.id}-${column}`;
                  return (
                    <td key={column} className="px-1 py-1">
                      <input
                        aria-label={`${label[column]}, série ${String(number)}`}
                        aria-invalid={invalid === cellId ? true : undefined}
                        inputMode={
                          column === "reps" ? "numeric" : column === "duration" ? "text" : "decimal"
                        }
                        placeholder="—"
                        defaultValue={cellText(one, column, kind, system)}
                        className={[
                          "rounded-control bg-surface-raised text-ink min-h-12 w-full min-w-0 border px-2 text-center text-[17px] font-bold tabular-nums",
                          invalid === cellId ? "border-danger" : "border-transparent",
                        ].join(" ")}
                        onBlur={(event) => {
                          if (event.target.value === cellText(one, column, kind, system)) return;
                          const value = readCell(event.target.value, column, kind, system);
                          if (value === undefined) {
                            setInvalid(cellId);
                            setMessage(`Série ${String(number)} : valeur à corriger.`);
                            return;
                          }
                          setInvalid(null);
                          write(one, { [FIELD[column]]: value });
                        }}
                      />
                    </td>
                  );
                })}
                <td className="py-1 pl-1">
                  <button
                    type="button"
                    aria-label={`Retirer la série ${String(number)}`}
                    className="rounded-control border-line text-ink-muted flex size-12 items-center justify-center border"
                    onClick={() => {
                      setMessage("");
                      removeSet.mutate(one.id, {
                        onSuccess: () => {
                          setMessage(`Série ${String(number)} retirée.`);
                        },
                      });
                    }}
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      className="size-5 fill-none stroke-current stroke-2"
                    >
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {sets.length === 0 && <p className="text-ink-muted">Aucune série prévue : ajoutez-en une.</p>}
      <p className="text-ink-muted text-sm">Une case vide se remplit en séance.</p>
      <Button
        block
        disabled={saveSet.isPending || sets.length >= MAX_PLANNED_SETS}
        onClick={addSet}
      >
        Ajouter une série
      </Button>
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const seconds = rest.trim() === "" ? null : Number(rest);
          if (
            seconds !== null &&
            !(Number.isInteger(seconds) && seconds >= MIN_REST && seconds <= MAX_REST)
          ) {
            setRestInvalid(true);
            return;
          }
          setRestInvalid(false);
          setMessage("");
          saveExercise.mutate(
            {
              id: planned.id,
              dayId: planned.day_id,
              exerciseId: planned.exercise_id,
              position: planned.position,
              restSeconds: seconds,
              note: note.trim() === "" ? null : note.trim(),
            },
            {
              onSuccess: () => {
                setMessage("Repos et note enregistrés.");
              },
            },
          );
        }}
      >
        <TextField
          label="Repos entre les séries (secondes)"
          hint="Vide : le repos de votre profil."
          inputMode="numeric"
          autoComplete="off"
          value={rest}
          error={
            restInvalid
              ? `Saisissez un repos entre ${String(MIN_REST)} et ${String(MAX_REST)} secondes.`
              : undefined
          }
          announceError
          onChange={(event) => {
            setRest(event.target.value);
            setRestInvalid(false);
          }}
        />
        <TextField
          label="Note de l’exercice"
          hint="Affichée en séance : réglage de la machine, consigne…"
          maxLength={1000}
          autoComplete="off"
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
        <Button type="submit" disabled={saveExercise.isPending}>
          Enregistrer repos et note
        </Button>
      </form>
      <p role="status" className="font-semibold empty:hidden">
        {message}
      </p>
      <div role="alert" className="empty:hidden">
        {failed && (
          <p className="rounded-control border-danger text-danger border p-4 font-semibold">
            {PLANNED_NOT_SAVED}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button variant="ghost" onClick={onDone}>
          Fermer
        </Button>
        <Button
          variant="danger"
          disabled={removeExercise.isPending}
          onClick={() => {
            removeExercise.mutate(planned.id, { onSuccess: onDone });
          }}
        >
          Retirer l’exercice
        </Button>
      </div>
    </div>
  );
}
