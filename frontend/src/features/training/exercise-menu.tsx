"use client";

import { useId, useState } from "react";

import type { Schemas } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { kilogramsToDisplay, type UnitSystem } from "@/shared/lib/units";
import { SelectField } from "@/shared/ui/select-field";

import { restText } from "./format";
import { warmupText } from "./plates";

type Item = Schemas["WorkoutExerciseDetailOut"];

/** Repos proposés par exercice (bornes de l'API : 15 s à 10 min). */
export const REST_CHOICES = [30, 45, 60, 75, 90, 120, 150, 180, 240, 300] as const;
const MAX_NOTE = 1000;

export interface ExerciseActions {
  /** Champs changés (envoyés en file, sur la dernière version de la ligne). */
  update: (change: Partial<Item>) => void;
  moveUp?: () => void;
  moveDown?: () => void;
  /** Lie l'exercice au suivant (même numéro de superset), ou l'en détache. */
  toggleSuperset?: () => void;
  replace: () => void;
  remove: () => void;
}

/**
 * Options d'un exercice en séance (ADR 0017) : note, repos, place, superset, remplacement,
 * retrait. Repliées derrière un bouton : la saisie des séries reste en tête de la carte.
 */
export function ExerciseMenu({
  item,
  defaultRest,
  actions,
  onAnnounce,
  system,
}: {
  item: Item;
  defaultRest: number;
  system: UnitSystem;
  actions: ExerciseActions;
  onAnnounce: (text: string) => void;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(item.note ?? "");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const name = item.exercise_name;
  // Charge de travail : première série de travail faite, sinon prévue (barre chargée seulement).
  const work =
    item.sets.find((one) => one.set_type !== "warmup")?.weight_kg ??
    item.planned_sets.find((one) => one.set_type !== "warmup")?.weight_kg ??
    null;
  const warmup =
    item.exercise_kind === "weight_reps" && work !== null
      ? warmupText(kilogramsToDisplay(work, system), system)
      : null;

  function say(text: string) {
    onAnnounce("");
    onAnnounce(text);
  }

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Options de ${name}`}
        className="rounded-control border-line text-ink ml-auto flex size-11 shrink-0 items-center justify-center border"
        onClick={() => {
          setOpen((value) => !value);
          setConfirmRemove(false);
        }}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 fill-current">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      <div id={panelId} hidden={!open} className="basis-full">
        {open && (
          <div className="border-line-subtle mt-2 flex flex-col gap-4 border-t pt-3">
            {warmup && <p className="text-ink-muted text-sm">{warmup}</p>}
            <div className="flex flex-col gap-2">
              <label htmlFor={`${panelId}-note`} className="font-semibold">
                Note de l’exercice
              </label>
              <textarea
                id={`${panelId}-note`}
                rows={2}
                maxLength={MAX_NOTE}
                value={note}
                placeholder="Réglage de la machine, sensation…"
                className="rounded-control border-line bg-surface-raised text-ink min-h-14 w-full border px-3 py-2"
                onChange={(event) => {
                  setNote(event.target.value);
                }}
                onBlur={() => {
                  const value = note.trim() === "" ? null : note.trim();
                  if (value === item.note) return;
                  actions.update({ note: value });
                  say(value === null ? "Note retirée." : "Note enregistrée.");
                }}
              />
            </div>
            <SelectField
              label="Repos après chaque série"
              value={item.rest_seconds ?? ""}
              onChange={(event) => {
                const value = event.target.value === "" ? null : Number(event.target.value);
                actions.update({ rest_seconds: value });
                say(`Repos de ${name} : ${restText(value ?? defaultRest)}.`);
              }}
            >
              <option value="">{`Par défaut (${restText(defaultRest)})`}</option>
              {REST_CHOICES.map((seconds) => (
                <option key={seconds} value={seconds}>
                  {restText(seconds)}
                </option>
              ))}
            </SelectField>
            <div className="grid grid-cols-2 gap-2">
              <Button
                disabled={!actions.moveUp}
                onClick={() => {
                  actions.moveUp?.();
                  say(`${name} monté d’un cran.`);
                }}
              >
                Monter
              </Button>
              <Button
                disabled={!actions.moveDown}
                onClick={() => {
                  actions.moveDown?.();
                  say(`${name} descendu d’un cran.`);
                }}
              >
                Descendre
              </Button>
            </div>
            {actions.toggleSuperset && (
              <Button
                onClick={() => {
                  actions.toggleSuperset?.();
                  say(
                    item.superset === null
                      ? `${name} en superset avec l’exercice suivant.`
                      : `${name} retiré du superset.`,
                  );
                }}
              >
                {item.superset === null
                  ? "Superset avec l’exercice suivant"
                  : "Retirer du superset"}
              </Button>
            )}
            <Button onClick={actions.replace}>Remplacer l’exercice</Button>
            {confirmRemove ? (
              <div className="flex flex-col gap-2">
                <p className="font-semibold">
                  {item.sets.length > 0
                    ? `Retirer ${name} et ses ${String(item.sets.length)} séries faites ?`
                    : `Retirer ${name} de la séance ?`}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    onClick={() => {
                      setConfirmRemove(false);
                    }}
                  >
                    Garder
                  </Button>
                  <Button variant="danger" onClick={actions.remove}>
                    Retirer
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                variant="danger"
                onClick={() => {
                  setConfirmRemove(true);
                }}
              >
                Retirer l’exercice
              </Button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
