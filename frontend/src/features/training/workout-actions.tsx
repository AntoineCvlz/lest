"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { TextLink } from "@/features/auth/text-link";
import type { Schemas } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { SelectField } from "@/shared/ui/select-field";
import { TextField } from "@/shared/ui/text-field";

import { usePrograms, useSaveAsRoutine, useSaveProgram } from "./use-programs";
import { useOngoingWorkout, useStartWorkout } from "./use-workout";
import { WORKOUT_DAY } from "./workout-history";

type Workout = Schemas["WorkoutDetailOut"];

export const ALREADY_ONGOING = "Une séance est déjà en cours : terminez-la avant d’en copier une.";
export const ROUTINE_NOT_SAVED = "Routine non enregistrée. Vérifiez le réseau et réessayez.";
const NEW_FOLDER = "";
const DEFAULT_FOLDER = "Mes routines";
const MAX_NAME = 80;

/**
 * Actions d'une séance passée (écrans de Hevy) : la refaire (« Copier la séance », séries
 * faites proposées) ou l'enregistrer comme nouvelle routine d'un dossier.
 */
export function WorkoutActions({ workout }: { workout: Workout }) {
  const router = useRouter();
  const ongoing = useOngoingWorkout();
  const start = useStartWorkout();
  const programs = usePrograms();
  const saveProgram = useSaveProgram();
  const saveAsRoutine = useSaveAsRoutine();
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [folder, setFolder] = useState<string | null>(null);
  const [folderName, setFolderName] = useState(DEFAULT_FOLDER);
  const [name, setName] = useState(
    () => workout.name || `Séance du ${WORKOUT_DAY.format(new Date(workout.started_at))}`,
  );
  const [saved, setSaved] = useState<{ programId: string; text: string } | null>(null);
  const folders = programs.data ?? [];
  const chosen = folder ?? folders[0]?.id ?? NEW_FOLDER;
  const failed = saveProgram.isError || saveAsRoutine.isError;

  async function save() {
    setSaved(null);
    const routineName = name.trim().slice(0, MAX_NAME) || DEFAULT_FOLDER;
    const programId =
      chosen === NEW_FOLDER
        ? (await saveProgram.mutateAsync({ name: folderName.trim() || DEFAULT_FOLDER })).id
        : chosen;
    const program = await saveAsRoutine.mutateAsync({
      workoutId: workout.id,
      programId,
      name: routineName,
    });
    setSaving(false);
    setSaved({
      programId,
      text: `Routine « ${routineName} » enregistrée dans « ${program.name} ».`,
    });
  }

  return (
    <section aria-labelledby="actions-seance" className="flex flex-col gap-4">
      <h2 id="actions-seance" className="text-xl font-bold">
        Refaire cette séance
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Button
          variant="primary"
          disabled={ongoing.isPending}
          onClick={() => {
            if (ongoing.data) {
              setMessage("");
              setMessage(ALREADY_ONGOING);
              return;
            }
            void start.mutate(undefined, workout).then(() => {
              router.push("/seance");
            });
          }}
        >
          Copier la séance
        </Button>
        <Button
          aria-expanded={saving}
          onClick={() => {
            setSaving((value) => !value);
            setSaved(null);
          }}
        >
          Enregistrer comme routine
        </Button>
      </div>
      <p role="status" className="font-semibold empty:hidden">
        {message || saved?.text}
      </p>
      {saved && (
        <TextLink href={`/seance/programmes/${saved.programId}`} className="self-start">
          Voir le dossier
        </TextLink>
      )}
      {saving && (
        <form
          noValidate
          aria-label="Enregistrer comme routine"
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (saveProgram.isPending || saveAsRoutine.isPending) return;
            save().catch(() => undefined);
          }}
        >
          <TextField
            label="Nom de la routine"
            autoComplete="off"
            maxLength={MAX_NAME}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
          <SelectField
            label="Dossier"
            value={chosen}
            onChange={(event) => {
              setFolder(event.target.value);
            }}
          >
            {folders.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
            <option value={NEW_FOLDER}>Nouveau dossier</option>
          </SelectField>
          {chosen === NEW_FOLDER && (
            <TextField
              label="Nom du nouveau dossier"
              autoComplete="off"
              maxLength={MAX_NAME}
              value={folderName}
              onChange={(event) => {
                setFolderName(event.target.value);
              }}
            />
          )}
          <div role="alert" className="empty:hidden">
            {failed && (
              <p className="rounded-control border-danger text-danger border p-4 font-semibold">
                {ROUTINE_NOT_SAVED}
              </p>
            )}
          </div>
          <Button type="submit" aria-disabled={saveProgram.isPending || saveAsRoutine.isPending}>
            Enregistrer la routine
          </Button>
        </form>
      )}
    </section>
  );
}
