import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { server } from "@/shared/test/msw-server";
import { renderWithQuery } from "@/shared/test/render";

import { isoDay, mondayOf } from "./training-stats-model";
import { STATS_UNAVAILABLE, TrainingStats } from "./training-stats";

const today = new Date();
const thisMonday = isoDay(mondayOf(today));
const firstOfMonth = isoDay(new Date(today.getFullYear(), today.getMonth(), 1));

function api(status = 200) {
  const asked: URLSearchParams[] = [];
  server.use(
    http.get("*/api/v1/me/profile/", () => new HttpResponse(null, { status: 404 })),
    http.get("*/api/v1/insights/training/", ({ request }) => {
      asked.push(new URL(request.url).searchParams);
      if (status !== 200) return new HttpResponse(null, { status });
      return HttpResponse.json({
        weeks: [
          { week: thisMonday, workouts: 2, duration_s: 7200, sets: 24, reps: 180, volume_kg: 6400 },
        ],
        days: [isoDay(today)],
        muscles: [
          { muscle: "Grand pectoral", sets: 12 },
          { muscle: "Triceps", sets: 6 },
        ],
        exercises: [
          {
            exercise_id: "8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a01",
            name: "Bench press",
            name_language: "en",
            sets: 12,
            workouts: 2,
          },
        ],
        records: 3,
      });
    }),
  );
  return asked;
}

describe("TrainingStats", () => {
  it("résume la période : totaux, semaine en cours, calendrier, muscles, exercices", async () => {
    const asked = api();
    renderWithQuery(<TrainingStats />);

    const totals = await screen.findByText("Semaines d’affilée");
    expect(totals.nextElementSibling).toHaveTextContent("1");
    expect(screen.getByText("Séances").nextElementSibling).toHaveTextContent("2");
    expect(screen.getByText("Records battus").nextElementSibling).toHaveTextContent("3");
    expect(screen.getByText("Cette semaine : 2 h 00")).toBeVisible();
    expect(screen.getByText(/^.+ : 1 jour entraîné$/)).toBeVisible();
    expect(screen.getByText(/, séance faite$/)).toBeInTheDocument();
    const muscles = screen.getByRole("table", { name: "Séries de travail par muscle principal" });
    expect(
      within(muscles)
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual(["Grand pectoral12", "Triceps6"]);
    expect(screen.getByRole("link", { name: /^Bench press/ })).toHaveAttribute(
      "href",
      "/exercices/8c5b0f4e-9b1a-4d43-9d55-0d6d6b1f1a01",
    );
    expect(asked[0]?.get("end")).toBe(isoDay(today));
  });

  it("change de période et de grandeur", async () => {
    const asked = api();
    const user = userEvent.setup();
    renderWithQuery(<TrainingStats />);

    await screen.findByText("Semaines d’affilée");
    await user.selectOptions(screen.getByRole("combobox", { name: "Grandeur" }), "volume_kg");
    expect(screen.getByText("Cette semaine : 6 400 kg")).toBeVisible();
    await user.click(screen.getByRole("radio", { name: "Ce mois" }));

    await waitFor(() => {
      expect(asked.at(-1)?.get("start")).toBe(firstOfMonth);
    });
  });

  it("annonce une panne", async () => {
    api(503);
    renderWithQuery(<TrainingStats />);

    expect(await screen.findByRole("alert")).toHaveTextContent(STATS_UNAVAILABLE);
  });
});
