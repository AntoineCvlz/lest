import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { server } from "@/shared/test/msw-server";
import { renderWithQuery } from "@/shared/test/render";

import { LIBRARY_UNAVAILABLE, NOT_ADDED, RoutineLibrary } from "./routine-library";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const routine = {
  key: "force-5x5",
  name: "Force 5x5",
  level: "Débutant",
  days_per_week: 3,
  description: "Peu d'exercices, lourds.",
  days: [
    {
      name: "Force A",
      exercises: [
        {
          exercise_id: "8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a01",
          name: "Squat",
          name_language: "fr",
          category: "legs",
          image: null,
          sets: 5,
          reps: 5,
        },
      ],
    },
  ],
};

function api(saveStatus = 200) {
  const bodies: { key: string; body: unknown }[] = [];
  server.use(
    http.get("*/api/v1/routine-library/", () => HttpResponse.json([routine])),
    http.get("*/api/v1/programs/", () => HttpResponse.json([])),
    http.post("*/api/v1/routine-library/:key/save/", async ({ request, params }) => {
      const body = (await request.json()) as { program_id: string };
      bodies.push({ key: String(params.key), body });
      return saveStatus === 200
        ? HttpResponse.json({ id: body.program_id, name: "Force 5x5", days: [] })
        : HttpResponse.json(
            { errors: [{ loc: ["program_id"], type: "too_many" }] },
            { status: 422 },
          );
    }),
  );
  return bodies;
}

describe("RoutineLibrary", () => {
  it("présente les programmes, leurs routines, et en ajoute un", async () => {
    const bodies = api();
    const user = userEvent.setup();
    renderWithQuery(<RoutineLibrary />);

    const card = await screen.findByRole("article", { name: "Force 5x5" });
    expect(card).toHaveTextContent("Débutant, 3 séances par semaine, 1 routine, 1 exercice");
    await user.click(within(card).getByText("Voir les routines"));
    expect(within(card).getByRole("region", { name: "Force A" })).toHaveTextContent("Squat5 × 5");
    await user.click(within(card).getByRole("button", { name: "Ajouter à mes programmes" }));

    expect(await within(card).findByText("« Force 5x5 » ajouté à vos programmes.")).toBeVisible();
    const link = within(card).getByRole("link", { name: "Ouvrir « Force 5x5 »" });
    expect(bodies).toEqual([
      { key: "force-5x5", body: { program_id: expect.stringMatching(UUID_V4) as string } },
    ]);
    expect(link).toHaveAttribute(
      "href",
      `/seance/programmes/${(bodies[0]?.body as { program_id: string }).program_id}`,
    );
  });

  it("annonce un ajout refusé et une bibliothèque indisponible", async () => {
    api(422);
    const user = userEvent.setup();
    const { unmount } = renderWithQuery(<RoutineLibrary />);

    await user.click(await screen.findByRole("button", { name: "Ajouter à mes programmes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(NOT_ADDED);
    unmount();

    server.use(
      http.get("*/api/v1/routine-library/", () => new HttpResponse(null, { status: 503 })),
    );
    renderWithQuery(<RoutineLibrary />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(LIBRARY_UNAVAILABLE);
    });
  });
});
