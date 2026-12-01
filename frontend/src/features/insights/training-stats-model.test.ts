import {
  allWeeks,
  isoDay,
  monthGrid,
  mondayOf,
  periodBounds,
  totalsOf,
  weekStreak,
} from "./training-stats-model";

function week(day: string, workouts: number, extra: Partial<{ volume_kg: number }> = {}) {
  return {
    week: day,
    workouts,
    duration_s: workouts * 3600,
    sets: workouts * 10,
    reps: 0,
    volume_kg: 0,
    ...extra,
  };
}

describe("périodes et semaines", () => {
  const today = new Date(2026, 11, 3, 20, 30); // jeudi 3 décembre, le soir

  it("borne les périodes à aujourd'hui, en date locale", () => {
    expect(periodBounds("month", today)).toEqual({ start: "2026-12-01", end: "2026-12-03" });
    expect(periodBounds("quarter", today)).toEqual({ start: "2026-09-05", end: "2026-12-03" });
    expect(periodBounds("year", today).start).toBe("2025-12-04");
    expect(isoDay(mondayOf(today))).toBe("2026-11-30");
  });

  it("complète les semaines sans séance et compte la série en cours", () => {
    const weeks = allWeeks(
      [week("2026-11-09", 2), week("2026-11-23", 1), week("2026-11-16", 3)],
      "2026-11-02",
      "2026-12-03",
    );

    expect(weeks.map((one) => [one.week, one.workouts])).toEqual([
      ["2026-11-02", 0],
      ["2026-11-09", 2],
      ["2026-11-16", 3],
      ["2026-11-23", 1],
      ["2026-11-30", 0],
    ]);
    // Semaine en cours encore vide : la série des trois semaines précédentes tient.
    expect(weekStreak(weeks)).toBe(3);
    expect(weekStreak([...weeks.slice(0, -1), week("2026-11-30", 1)])).toBe(4);
    expect(weekStreak([week("2026-11-23", 0), week("2026-11-30", 0)])).toBe(0);
    expect(totalsOf(weeks)).toMatchObject({ workouts: 6, durationS: 6 * 3600, sets: 60 });
  });

  it("dessine un mois du lundi au dimanche", () => {
    const grid = monthGrid(2026, 11); // décembre 2026 : commence un mardi

    expect(grid[0]?.map((day) => day?.getDate() ?? null)).toEqual([null, 1, 2, 3, 4, 5, 6]);
    expect(grid.at(-1)?.filter(Boolean).at(-1)?.getDate()).toBe(31);
    expect(grid.every((row) => row.length === 7)).toBe(true);
  });
});
