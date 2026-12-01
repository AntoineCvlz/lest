import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { server } from "@/shared/test/msw-server";
import { renderWithQuery } from "@/shared/test/render";

import { KIND_LOCKED } from "./custom-exercise-form";
import { IN_USE } from "./custom-exercise-manage";
import { ExerciseSheet } from "./exercise-sheet";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const ID = "8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a04";
const sled = {
  id: ID,
  name: "Poussée de traîneau",
  name_language: "fr",
  category: "legs",
  kind: "weight_distance",
  muscles: [],
  secondary_muscles: [],
  equipment: [{ id: 1, name: "Barre" }],
  license: "",
  license_author: "",
  is_active: true,
  is_custom: true,
  image: null,
  images: [],
};

function api({ deleteStatus = 204, putStatus = 200 } = {}) {
  const writes: { method: string; body: unknown }[] = [];
  server.use(
    http.get(`*/api/v1/exercises/${ID}/`, () => HttpResponse.json(sled)),
    http.get(`*/api/v1/exercises/${ID}/records/`, () => HttpResponse.json({ history: [] })),
    http.get(`*/api/v1/exercises/${ID}/history/`, () =>
      HttpResponse.json({ items: [], next_cursor: null }),
    ),
    http.get("*/api/v1/exercise-filters/", () =>
      HttpResponse.json({ categories: [], muscles: [], equipment: [{ id: 1, name: "Barre" }] }),
    ),
    http.get("*/api/v1/custom-exercises/", () => HttpResponse.json({ items: [sled] })),
    http.get("*/api/v1/me/profile/", () => new HttpResponse(null, { status: 404 })),
    http.put(`*/api/v1/custom-exercises/${ID}/`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      writes.push({ method: "PUT", body });
      if (putStatus !== 200) {
        return HttpResponse.json(
          { errors: [{ loc: ["kind"], type: "locked" }] },
          { status: putStatus },
        );
      }
      return HttpResponse.json({ ...sled, ...body });
    }),
    http.delete(`*/api/v1/custom-exercises/${ID}/`, () => {
      writes.push({ method: "DELETE", body: null });
      return deleteStatus === 204
        ? new HttpResponse(null, { status: 204 })
        : HttpResponse.json({ detail: "utilisé" }, { status: deleteStatus });
    }),
  );
  return writes;
}

describe("CustomExerciseManage", () => {
  beforeEach(() => {
    push.mockClear();
  });

  it("ne crédite pas RepDB et modifie l'exercice, focus rendu au bouton", async () => {
    const writes = api();
    const user = userEvent.setup();
    renderWithQuery(<ExerciseSheet id={ID} />);

    await user.click(await screen.findByRole("button", { name: "Modifier" }));
    expect(screen.queryByRole("link", { name: /RepDB/ })).toBeNull();
    const name = screen.getByRole("textbox", { name: "Nom" });
    expect(name).toHaveValue("Poussée de traîneau");
    expect(screen.getByRole("combobox", { name: /^À noter à chaque série/ })).toHaveValue(
      "weight_distance",
    );
    await user.clear(name);
    await user.type(name, "Traîneau lourd");
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(await screen.findByText("Exercice « Traîneau lourd » enregistré.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Modifier" })).toHaveFocus();
    expect(writes[0]?.body).toEqual({
      name: "Traîneau lourd",
      kind: "weight_distance",
      category: "legs",
      muscle_ids: [],
      equipment_ids: [1],
      is_active: true,
    });
  });

  it("archive l'exercice en gardant ses champs", async () => {
    const writes = api();
    const user = userEvent.setup();
    renderWithQuery(<ExerciseSheet id={ID} />);

    await user.click(await screen.findByRole("button", { name: "Archiver" }));

    expect(
      await screen.findByText("Exercice archivé : absent des choix, gardé dans l’historique."),
    ).toBeVisible();
    expect(writes[0]?.body).toMatchObject({ name: "Poussée de traîneau", is_active: false });
  });

  it("supprime après confirmation, ou propose d'archiver s'il a servi", async () => {
    api({ deleteStatus: 409 });
    const user = userEvent.setup();
    renderWithQuery(<ExerciseSheet id={ID} />);

    await user.click(await screen.findByRole("button", { name: "Supprimer" }));
    expect(screen.getByText("Supprimer définitivement « Poussée de traîneau » ?")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Supprimer définitivement" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(IN_USE);
    expect(push).not.toHaveBeenCalled();

    api();
    await user.click(screen.getByRole("button", { name: "Supprimer" }));
    await user.click(screen.getByRole("button", { name: "Supprimer définitivement" }));
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/exercices");
    });
  });

  it("explique un type figé par l'historique", async () => {
    api({ putStatus: 422 });
    const user = userEvent.setup();
    renderWithQuery(<ExerciseSheet id={ID} />);

    await user.click(await screen.findByRole("button", { name: "Modifier" }));
    await user.selectOptions(
      screen.getByRole("combobox", { name: /^À noter à chaque série/ }),
      "duration",
    );
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(KIND_LOCKED);
  });
});
