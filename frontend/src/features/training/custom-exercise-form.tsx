"use client";

import { useEffect, useRef, useState } from "react";

import type { Schemas } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { SelectField } from "@/shared/ui/select-field";
import { TextField } from "@/shared/ui/text-field";

import { CATEGORY_LABELS, type Category } from "./categories";
import {
  CustomExerciseRefused,
  type ExerciseKind,
  useSaveCustomExercise,
} from "./use-custom-exercises";
import { useExerciseFilters } from "./use-exercises";

type Exercise = Schemas["ExerciseDetailOut"];

export const NAME_MISSING = "Saisissez le nom de l’exercice.";
export const TOO_MANY = "Vous avez atteint 300 exercices perso : archivez-en avant d’en créer.";
export const NOT_SAVED = "Exercice non enregistré. Vérifiez le réseau et réessayez.";
const MAX_NAME = 80;

/** Ce qu'on note à chaque série, par type d'exercice (ADR 0017). */
export const KIND_LABELS: Record<ExerciseKind, string> = {
  weight_reps: "Charge et répétitions",
  reps: "Répétitions (poids du corps)",
  weighted_reps: "Lest et répétitions",
  assisted_reps: "Assistance et répétitions",
  duration: "Durée",
  distance_duration: "Distance et durée",
  weight_distance: "Charge et distance (portés)",
};

const KINDS = Object.entries(KIND_LABELS) as [ExerciseKind, string][];
const CATEGORIES = Object.entries(CATEGORY_LABELS) as [Category, string][];

function failureText(error: unknown): string {
  return error instanceof CustomExerciseRefused && error.codes.includes("too_many")
    ? TOO_MANY
    : NOT_SAVED;
}

/**
 * Création d'un exercice perso : nom, ce qu'on note à chaque série, catégorie, muscle et
 * équipement facultatifs. `initialName` reprend la recherche qui n'a rien trouvé.
 */
export function CustomExerciseForm({
  initialName = "",
  onSaved,
  onCancel,
}: {
  initialName?: string;
  onSaved: (exercise: Exercise) => void;
  onCancel: () => void;
}) {
  const save = useSaveCustomExercise();
  const filters = useExerciseFilters();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialName.slice(0, MAX_NAME));
  const [nameError, setNameError] = useState<string | undefined>();
  const [kind, setKind] = useState<ExerciseKind>("weight_reps");
  const [category, setCategory] = useState<Category>("chest");
  const [muscle, setMuscle] = useState("");
  const [equipment, setEquipment] = useState("");

  // Le bouton « Créer un exercice » a disparu : le focus va au premier champ.
  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  return (
    <form
      noValidate
      aria-label="Nouvel exercice"
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (save.isPending) return;
        if (name.trim() === "") {
          setNameError(NAME_MISSING);
          nameRef.current?.focus();
          return;
        }
        save.mutate(
          {
            name: name.trim(),
            kind,
            category,
            muscleIds: muscle === "" ? [] : [Number(muscle)],
            equipmentIds: equipment === "" ? [] : [Number(equipment)],
          },
          { onSuccess: onSaved },
        );
      }}
    >
      <TextField
        ref={nameRef}
        label="Nom"
        autoComplete="off"
        maxLength={MAX_NAME}
        value={name}
        error={nameError}
        onChange={(event) => {
          setName(event.target.value);
          setNameError(undefined);
        }}
      />
      <SelectField
        label="À noter à chaque série"
        hint="Fixé dès que l’exercice sert dans une séance."
        value={kind}
        onChange={(event) => {
          setKind(event.target.value as ExerciseKind);
        }}
      >
        {KINDS.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Catégorie"
        value={category}
        onChange={(event) => {
          setCategory(event.target.value as Category);
        }}
      >
        {CATEGORIES.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <SelectField
          label="Muscle principal"
          value={muscle}
          disabled={!filters.data}
          onChange={(event) => {
            setMuscle(event.target.value);
          }}
        >
          <option value="">Aucun</option>
          {filters.data?.muscles.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Équipement"
          value={equipment}
          disabled={!filters.data}
          onChange={(event) => {
            setEquipment(event.target.value);
          }}
        >
          <option value="">Aucun</option>
          {filters.data?.equipment.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </SelectField>
      </div>
      <div role="alert" className="empty:hidden">
        {save.isError && (
          <p className="rounded-control border-danger text-danger border p-4 font-semibold">
            {failureText(save.error)}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="primary" aria-disabled={save.isPending}>
          {save.isPending ? "Création…" : "Créer l’exercice"}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
