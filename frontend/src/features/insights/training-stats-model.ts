import type { Schemas } from "@/shared/api/client";

type StatsWeek = Schemas["StatsWeekOut"];

export type Period = "month" | "quarter" | "year";

export const PERIODS: readonly { value: Period; label: string }[] = [
  { value: "month", label: "Ce mois" },
  { value: "quarter", label: "3 mois" },
  { value: "year", label: "1 an" },
];

/** Date locale ISO (AAAA-MM-JJ), sans passer par UTC (une séance du soir resterait la veille). */
export function isoDay(day: Date): string {
  return [
    String(day.getFullYear()),
    String(day.getMonth() + 1).padStart(2, "0"),
    String(day.getDate()).padStart(2, "0"),
  ].join("-");
}

function addDays(day: Date, count: number): Date {
  const next = new Date(day);
  next.setDate(next.getDate() + count);
  return next;
}

/** Bornes demandées à l'API : du 1er du mois, ou 90 jours, ou 365 jours, jusqu'à aujourd'hui. */
export function periodBounds(period: Period, today: Date): { start: string; end: string } {
  const start =
    period === "month"
      ? new Date(today.getFullYear(), today.getMonth(), 1)
      : addDays(today, period === "quarter" ? -89 : -364);
  return { start: isoDay(start), end: isoDay(today) };
}

/** Lundi de la semaine de `day` (semaines de l'API : `TruncWeek`, lundi). */
export function mondayOf(day: Date): Date {
  return addDays(day, -((day.getDay() + 6) % 7));
}

/** Toutes les semaines de la période, celles sans séance à zéro, de la plus ancienne. */
export function allWeeks(weeks: readonly StatsWeek[], start: string, end: string): StatsWeek[] {
  const known = new Map(weeks.map((week) => [week.week, week]));
  const result: StatsWeek[] = [];
  for (
    let monday = mondayOf(new Date(`${start}T12:00:00`));
    isoDay(monday) <= end;
    monday = addDays(monday, 7)
  ) {
    const key = isoDay(monday);
    result.push(
      known.get(key) ?? {
        week: key,
        workouts: 0,
        duration_s: 0,
        sets: 0,
        reps: 0,
        volume_kg: 0,
      },
    );
  }
  return result;
}

/**
 * Semaines d'affilée avec au moins une séance, jusqu'à cette semaine ; une semaine en cours
 * encore vide ne rompt pas la série (elle n'est pas finie).
 */
export function weekStreak(weeks: readonly StatsWeek[]): number {
  const ordered = weeks.toReversed();
  const [current, ...previous] = ordered;
  if (!current) return 0;
  const counted = current.workouts > 0 ? ordered : previous;
  let streak = 0;
  for (const week of counted) {
    if (week.workouts === 0) break;
    streak += 1;
  }
  return streak;
}

export interface Totals {
  workouts: number;
  durationS: number;
  volumeKg: number;
  sets: number;
}

export function totalsOf(weeks: readonly StatsWeek[]): Totals {
  return weeks.reduce<Totals>(
    (sum, week) => ({
      workouts: sum.workouts + week.workouts,
      durationS: sum.durationS + week.duration_s,
      volumeKg: sum.volumeKg + week.volume_kg,
      sets: sum.sets + week.sets,
    }),
    { workouts: 0, durationS: 0, volumeKg: 0, sets: 0 },
  );
}

/** Jours d'un mois en semaines du lundi au dimanche ; `null` hors du mois. */
export function monthGrid(year: number, month: number): (Date | null)[][] {
  const first = new Date(year, month, 1);
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array.from({ length: (first.getDay() + 6) % 7 }, () => null),
    ...Array.from({ length: days }, (_, index) => new Date(year, month, index + 1)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, row) => cells.slice(row * 7, row * 7 + 7));
}
