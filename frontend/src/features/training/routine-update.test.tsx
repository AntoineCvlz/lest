import { onlineManager } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { server } from "@/shared/test/msw-server";
import { renderWithQuery } from "@/shared/test/render";

import { NO_ROUTINE, ROUTINE_OFFLINE, ROUTINE_UPDATED, RoutineUpdate } from "./routine-update";

const WORKOUT_ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const PATH = `*/api/v1/workouts/${WORKOUT_ID}/update-routine/`;

function api(status = 200) {
  const calls: string[] = [];
  server.use(
    http.post(PATH, ({ params }) => {
      calls.push(String(params.workout_id ?? WORKOUT_ID));
      if (status === 409) {
        return HttpResponse.json(
          { type: "urn:lest:problem:no-routine", status: 409 },
          { status: 409, headers: { "Content-Type": "application/problem+json" } },
        );
      }
      return HttpResponse.json({ id: "p", name: "PPL", days: [] });
    }),
    http.get("*/api/v1/programs/", () => HttpResponse.json([])),
  );
  return calls;
}

describe("RoutineUpdate", () => {
  afterEach(() => {
    onlineManager.setOnline(true);
  });

  it("met la routine à jour, l'annonce et rend le focus au titre", async () => {
    const calls = api();
    const user = userEvent.setup();
    renderWithQuery(<RoutineUpdate workoutId={WORKOUT_ID} routineName="Poussée" />);

    expect(screen.getByRole("heading", { name: "Routine « Poussée »" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Mettre à jour la routine" }));

    expect(await screen.findByText(ROUTINE_UPDATED)).toBeVisible();
    expect(calls).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Mettre à jour la routine" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Routine « Poussée »" })).toHaveFocus();
  });

  it("dit que la routine n'existe plus (409)", async () => {
    api(409);
    const user = userEvent.setup();
    renderWithQuery(<RoutineUpdate workoutId={WORKOUT_ID} routineName="" />);

    expect(screen.getByRole("heading", { name: "Routine suivie" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Mettre à jour la routine" }));

    expect(await screen.findByText(NO_ROUTINE)).toBeVisible();
  });

  it("demande le réseau sans rien envoyer", async () => {
    const calls = api();
    onlineManager.setOnline(false);
    const user = userEvent.setup();
    renderWithQuery(<RoutineUpdate workoutId={WORKOUT_ID} routineName="Poussée" />);

    await user.click(screen.getByRole("button", { name: "Mettre à jour la routine" }));

    expect(await screen.findByText(ROUTINE_OFFLINE)).toBeVisible();
    await waitFor(() => {
      expect(calls).toHaveLength(0);
    });
  });
});
