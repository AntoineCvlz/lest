"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import type { Schemas } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";

import { CustomExerciseForm } from "./custom-exercise-form";
import {
  CustomExerciseRefused,
  useDeleteCustomExercise,
  useSaveCustomExercise,
} from "./use-custom-exercises";

type Exercise = Schemas["ExerciseDetailOut"];

export const IN_USE =
  "Cet exercice sert dans une séance ou une routine : archivez-le plutôt, l’historique reste.";
export const NOT_CHANGED = "Changement non enregistré. Vérifiez le réseau et réessayez.";

/**
 * Gestion d'un exercice perso depuis sa fiche : le modifier, l'archiver (absent des choix,
 * gardé dans l'historique) ou le réactiver, le supprimer s'il n'a jamais servi.
 */
export function CustomExerciseManage({ exercise }: { exercise: Exercise }) {
  const router = useRouter();
  const save = useSaveCustomExercise();
  const remove = useDeleteCustomExercise();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  const editButton = useRef<HTMLButtonElement>(null);
  const inUse = remove.error instanceof CustomExerciseRefused && remove.error.status === 409;
  const failed = (remove.isError && !inUse) || save.isError;

  function say(text: string) {
    setMessage("");
    setMessage(text);
  }

  function closeEditor(text?: string) {
    flushSync(() => {
      setEditing(false);
      if (text) say(text);
    });
    editButton.current?.focus();
  }

  if (editing) {
    return (
      <section aria-labelledby="modifier-exercice" className="flex flex-col gap-5">
        <h2 id="modifier-exercice" className="text-xl font-bold">
          Modifier l’exercice
        </h2>
        <CustomExerciseForm
          exercise={exercise}
          onCancel={() => {
            closeEditor();
          }}
          onSaved={(saved) => {
            closeEditor(`Exercice « ${saved.name} » enregistré.`);
          }}
        />
      </section>
    );
  }

  return (
    <section aria-labelledby="mon-exercice" className="flex flex-col gap-3">
      <h2 id="mon-exercice" className="text-xl font-bold">
        Mon exercice
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Button
          ref={editButton}
          onClick={() => {
            setMessage("");
            setEditing(true);
          }}
        >
          Modifier
        </Button>
        <Button
          disabled={save.isPending}
          onClick={() => {
            const isActive = !exercise.is_active;
            save.mutate(
              {
                id: exercise.id,
                name: exercise.name,
                kind: exercise.kind,
                category: exercise.category,
                muscleIds: exercise.muscles.map((one) => one.id),
                equipmentIds: exercise.equipment.map((one) => one.id),
                isActive,
              },
              {
                onSuccess: () => {
                  say(
                    isActive
                      ? "Exercice réactivé : il revient dans les choix."
                      : "Exercice archivé : absent des choix, gardé dans l’historique.",
                  );
                },
              },
            );
          }}
        >
          {exercise.is_active ? "Archiver" : "Réactiver"}
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            setMessage("");
            remove.reset();
            setConfirming(true);
          }}
        >
          Supprimer
        </Button>
      </div>
      {confirming && (
        <div className="flex flex-col gap-2">
          <p className="font-semibold">{`Supprimer définitivement « ${exercise.name} » ?`}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              onClick={() => {
                setConfirming(false);
              }}
            >
              Garder
            </Button>
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() => {
                remove.mutate(exercise.id, {
                  onSuccess: () => {
                    router.push("/exercices");
                  },
                  onSettled: () => {
                    setConfirming(false);
                  },
                });
              }}
            >
              Supprimer définitivement
            </Button>
          </div>
        </div>
      )}
      <p role="status" className="font-semibold empty:hidden">
        {message}
      </p>
      <div role="alert" className="empty:hidden">
        {(inUse || failed) && (
          <p className="rounded-control border-danger text-danger border p-4 font-semibold">
            {inUse ? IN_USE : NOT_CHANGED}
          </p>
        )}
      </div>
    </section>
  );
}
