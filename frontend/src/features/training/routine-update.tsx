"use client";

import { onlineManager, useIsMutating } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { QUEUED_KEY } from "@/features/offline/queue";
import { Button } from "@/shared/ui/button";

import { NoRoutineError, useUpdateRoutine } from "./use-programs";

export const ROUTINE_UPDATED = "Routine mise à jour avec cette séance.";
export const NO_ROUTINE = "La routine de cette séance n’existe plus : rien n’a été modifié.";
export const ROUTINE_OFFLINE = "Réseau nécessaire pour mettre à jour la routine.";
export const ROUTINE_FAILED = "Mise à jour de la routine impossible. Réessayez dans un instant.";

/**
 * Après une séance faite depuis une routine : proposer d'y reporter les séries faites. Attend
 * que les saisies en file soient parties (la mise à jour lit les séries sur le serveur).
 */
export function RoutineUpdate({
  workoutId,
  routineName,
}: {
  workoutId: string;
  routineName: string;
}) {
  const update = useUpdateRoutine();
  const waiting = useIsMutating({ mutationKey: QUEUED_KEY }) > 0;
  const [message, setMessage] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const blocked = waiting || update.isPending;

  return (
    <section aria-labelledby="mise-a-jour-routine" className="flex flex-col gap-3">
      <h2 id="mise-a-jour-routine" ref={headingRef} tabIndex={-1} className="text-xl font-bold">
        {routineName ? `Routine « ${routineName} »` : "Routine suivie"}
      </h2>
      <p id="mise-a-jour-routine-aide" className="text-ink-muted">
        Les séries faites remplacent les séries prévues ; les exercices ajoutés rejoignent la
        routine. Aucun exercice n’en est retiré.
      </p>
      {!update.isSuccess && (
        <Button
          block
          aria-disabled={blocked}
          aria-describedby="mise-a-jour-routine-aide"
          onClick={() => {
            if (blocked) return;
            setMessage("");
            if (!onlineManager.isOnline()) {
              setMessage(ROUTINE_OFFLINE);
              return;
            }
            update.mutate(workoutId, {
              onSuccess: () => {
                setMessage(ROUTINE_UPDATED);
                // Le bouton disparaît : le focus va au titre de la section.
                headingRef.current?.focus();
              },
              onError: (error) => {
                setMessage(error instanceof NoRoutineError ? NO_ROUTINE : ROUTINE_FAILED);
              },
            });
          }}
        >
          {waiting ? "Envoi des séries en cours…" : "Mettre à jour la routine"}
        </Button>
      )}
      <p role="status" className="font-semibold empty:hidden">
        {message}
      </p>
    </section>
  );
}
