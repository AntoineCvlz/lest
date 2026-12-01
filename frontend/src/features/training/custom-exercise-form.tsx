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
export const KIND_LOCKED =
  "Cet exercice sert déjà dans une séance : ce qu’on note à chaque série ne peut plus changer.";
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
  if (!(error instanceof CustomExerciseRefused)) return NOT_SAVED;
  if (error.codes.includes("too_many")) return TOO_MANY;
  return error.codes.includes("locked") ? KIND_LOCKED : NOT_SAVED;
}

/**
 * Création ou modification d'un exercice perso : nom, ce qu'on note à chaque série, catégorie,
 * muscle et équipement facultatifs. `initialName` reprend la recherche qui n'a rien trouvé ;
 * `exercise` : l'exercice modifié (son archivage est gardé).
 */
export function CustomExerciseForm({
  initialName = "",
  exercise,
  onSaved,
  onCancel,
}: {
  initialName?: string;
  exercise?: Exercise;
  onSaved: (exercise: Exercise) => void;
  onCancel: () => void;
}) {
  const save = useSaveCustomExercise();
  const filters = useExerciseFilters();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState((exercise?.name ?? initialName).slice(0, MAX_NAME));
  const [nameError, setNameError] = useState<string | undefined>();
  const [kind, setKind] = useState<ExerciseKind>(exercise?.kind ?? "weight_reps");
  const [category, setCategory] = useState<Category>(exercise?.category ?? "chest");
  const [muscle, setMuscle] = useState(String(exercise?.muscles[0]?.id ?? ""));
  const [equipment, setEquipment] = useState(String(exercise?.equipment[0]?.id ?? ""));

  // Le bouton « Créer un exercice » a disparu : le focus va au premier champ.
  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  return (
    <form
      noValidate
      aria-label={exercise ? `Modifier ${exercise.name}` : "Nouvel exercice"}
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
            ...(exercise && { id: exercise.id, isActive: exercise.is_active }),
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
          {save.isPending ? "Enregistrement…" : exercise ? "Enregistrer" : "Créer l’exercice"}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
