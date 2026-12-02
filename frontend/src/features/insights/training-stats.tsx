"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";

import { useProfile } from "@/features/profile/use-profile";
import { weightText } from "@/features/training/format";
import { fetchClient, type Schemas } from "@/shared/api/client";
import type { UnitSystem } from "@/shared/lib/units";
import { BarChart } from "@/shared/ui/bar-chart";
import { Button } from "@/shared/ui/button";
import { ChoiceGroup } from "@/shared/ui/choice-group";
import { SelectField } from "@/shared/ui/select-field";

import { INSIGHTS_KEY } from "./query-keys";
import {
  allWeeks,
  isoDay,
  monthGrid,
  type Period,
  PERIODS,
  periodBounds,
  totalsOf,
  weekStreak,
} from "./training-stats-model";
import { DashboardRequestFailed } from "./use-dashboard";

type Stats = Schemas["TrainingStatsOut"];
type StatsWeek = Schemas["StatsWeekOut"];
type WeekMetric = "duration_s" | "volume_kg" | "reps" | "sets";

export const STATS_UNAVAILABLE = "Statistiques indisponibles. Réessayez dans un instant.";
const SECTION = "flex flex-col gap-4";
const TITLE = "type-title text-[22px] font-extrabold";
const SHORT_DAY = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
const MONTH = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
const LONG_DAY = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
});
const WEEKDAYS = [
  ["L", "lundi"],
  ["M", "mardi"],
  ["M", "mercredi"],
  ["J", "jeudi"],
  ["V", "vendredi"],
  ["S", "samedi"],
  ["D", "dimanche"],
] as const;

const WEEK_METRICS: readonly { value: WeekMetric; label: string }[] = [
  { value: "duration_s", label: "Durée" },
  { value: "volume_kg", label: "Volume" },
  { value: "reps", label: "Répétitions" },
  { value: "sets", label: "Séries" },
];

function useTrainingStats(start: string, end: string) {
  return useQuery({
    queryKey: [...INSIGHTS_KEY, "training", start, end],
    queryFn: async (): Promise<Stats> => {
      const { data, response } = await fetchClient.GET("/api/v1/insights/training/", {
        params: { query: { start, end } },
      });
      if (!data) throw new DashboardRequestFailed(response.status);
      return data;
    },
    retry: false,
    staleTime: 0,
  });
}

function hours(seconds: number): string {
  const total = Math.round(seconds / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h === 0 ? `${String(m)} min` : `${String(h)} h ${String(m).padStart(2, "0")}`;
}

function weekValue(week: StatsWeek, metric: WeekMetric, system: UnitSystem): string {
  switch (metric) {
    case "duration_s":
      return hours(week.duration_s);
    case "volume_kg":
      return weightText(Math.round(week.volume_kg), system);
    case "reps":
      return `${String(week.reps)} reps`;
    case "sets":
      return `${String(week.sets)} séries`;
  }
}

function plural(count: number, one: string, many: string): string {
  return `${String(count)} ${count > 1 ? many : one}`;
}

function Totals({
  stats,
  weeks,
  system,
}: {
  stats: Stats;
  weeks: StatsWeek[];
  system: UnitSystem;
}) {
  const totals = totalsOf(weeks);
  const streak = weekStreak(weeks);
  const cells: [string, string][] = [
    ["Séances", String(totals.workouts)],
    ["Durée", hours(totals.durationS)],
    ["Volume", weightText(Math.round(totals.volumeKg), system)],
    ["Séries", String(totals.sets)],
    ["Records battus", String(stats.records)],
    ["Semaines d’affilée", String(streak)],
  ];
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-3 tabular-nums">
      {cells.map(([label, value]) => (
        <div key={label} className="rounded-control bg-surface flex flex-col gap-1 p-3">
          <dt className="text-ink-muted text-sm">{label}</dt>
          <dd className="type-value text-[22px] font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Calendar({ days, start, end }: { days: readonly string[]; start: string; end: string }) {
  const last = new Date(`${end}T12:00:00`);
  const first = new Date(`${start}T12:00:00`);
  const [shown, setShown] = useState({ year: last.getFullYear(), month: last.getMonth() });
  const trained = new Set(days);
  const monthKey = shown.year * 12 + shown.month;
  const canGoBack = monthKey > first.getFullYear() * 12 + first.getMonth();
  const canGoForward = monthKey < last.getFullYear() * 12 + last.getMonth();
  const monthName = MONTH.format(new Date(shown.year, shown.month, 1));
  const count = monthGrid(shown.year, shown.month)
    .flat()
    .filter((day) => day && trained.has(isoDay(day))).length;

  function move(delta: number) {
    const next = monthKey + delta;
    setShown({ year: Math.floor(next / 12), month: next % 12 });
  }

  return (
    <section aria-labelledby="calendrier" className={SECTION}>
      <h2 id="calendrier" className={TITLE}>
        Calendrier
      </h2>
      <div className="flex items-center justify-between gap-3">
        <Button
          aria-label="Mois précédent"
          disabled={!canGoBack}
          onClick={() => {
            move(-1);
          }}
        >
          ‹
        </Button>
        <p aria-live="polite" className="font-semibold first-letter:uppercase">
          {`${monthName} : ${plural(count, "jour entraîné", "jours entraînés")}`}
        </p>
        <Button
          aria-label="Mois suivant"
          disabled={!canGoForward}
          onClick={() => {
            move(1);
          }}
        >
          ›
        </Button>
      </div>
      <table className="w-full table-fixed text-center tabular-nums">
        <caption className="sr-only">{`Jours entraînés en ${monthName}`}</caption>
        <thead>
          <tr>
            {WEEKDAYS.map(([short, full]) => (
              <th key={full} scope="col" className="text-ink-muted pb-1 text-sm font-semibold">
                <abbr title={full} className="no-underline">
                  {short}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthGrid(shown.year, shown.month).map((row, index) => (
            <tr key={index}>
              {row.map((day, column) => {
                if (!day) return <td key={column} />;
                const done = trained.has(isoDay(day));
                return (
                  <td key={column} className="p-0.5">
                    <span
                      className={[
                        "rounded-control flex min-h-10 items-center justify-center",
                        done ? "bg-done text-ink font-extrabold" : "text-ink-muted",
                      ].join(" ")}
                    >
                      <span aria-hidden="true">{day.getDate()}</span>
                      <span className="sr-only">
                        {`${LONG_DAY.format(day)}${done ? ", séance faite" : ""}`}
                      </span>
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Muscles({ muscles }: { muscles: Stats["muscles"] }) {
  const most = Math.max(1, ...muscles.map((one) => one.sets));
  return (
    <section aria-labelledby="muscles" className={SECTION}>
      <h2 id="muscles" className={TITLE}>
        Séries par muscle
      </h2>
      {muscles.length === 0 ? (
        <p className="text-ink-muted">Aucune série de travail sur la période.</p>
      ) : (
        <table className="w-full table-fixed text-left text-sm tabular-nums [overflow-wrap:anywhere]">
          <caption className="sr-only">Séries de travail par muscle principal</caption>
          <thead>
            <tr className="border-line-subtle border-b">
              <th scope="col" className="w-2/5 py-2 pr-3 font-semibold">
                Muscle
              </th>
              <th scope="col" className="py-2 font-semibold">
                Séries
              </th>
            </tr>
          </thead>
          <tbody>
            {muscles.map((one) => (
              <tr key={one.muscle} className="border-line-subtle border-b">
                <th scope="row" className="py-2 pr-3 font-semibold">
                  {one.muscle}
                </th>
                <td className="py-2">
                  <span className="flex items-center gap-2">
                    {/* Barre décorative : la valeur est écrite à côté. */}
                    <svg aria-hidden="true" viewBox="0 0 100 8" className="h-2 min-w-0 flex-1">
                      <rect
                        width={(one.sets / most) * 100}
                        height="8"
                        rx="2"
                        className="fill-ink"
                      />
                    </svg>
                    <span className="w-8 text-right font-bold">{one.sets}</span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Exercises({ exercises }: { exercises: Stats["exercises"] }) {
  return (
    <section aria-labelledby="exercices-faits" className={SECTION}>
      <h2 id="exercices-faits" className={TITLE}>
        Exercices les plus faits
      </h2>
      {exercises.length === 0 ? (
        <p className="text-ink-muted">Aucun exercice sur la période.</p>
      ) : (
        <ol aria-labelledby="exercices-faits" className="border-line-subtle border-t">
          {exercises.map((one) => (
            <li key={one.exercise_id} className="border-line-subtle border-b">
              <Link
                href={`/exercices/${one.exercise_id}`}
                className="hover:bg-surface flex min-h-14 flex-col justify-center gap-0.5 px-1 py-2"
              >
                <span className="font-bold" lang={one.name_language}>
                  {one.name}
                </span>
                <span className="text-ink-muted text-sm">
                  {`${plural(one.sets, "série", "séries")}, ${plural(one.workouts, "séance", "séances")}`}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/**
 * Statistiques d'entraînement du profil (écrans de Hevy) : totaux et série de semaines,
 * graphique par semaine (grandeur au choix), calendrier, séries par muscle, exercices les plus
 * faits. Une requête par période.
 */
export function TrainingStats() {
  const profile = useProfile();
  const system = profile.data?.unit_system ?? "metric";
  const [period, setPeriod] = useState<Period>("quarter");
  const [today] = useState(() => new Date());
  const { start, end } = periodBounds(period, today);
  const stats = useTrainingStats(start, end);
  const [metric, setMetric] = useState<WeekMetric>("duration_s");

  return (
    <div className="flex flex-col gap-10">
      <ChoiceGroup legend="Période" options={PERIODS} value={period} onChange={setPeriod} />
      {stats.isPending && <p className="text-ink-muted">Chargement des statistiques…</p>}
      {stats.isError && (
        <p
          role="alert"
          className="rounded-control border-danger text-danger border p-4 font-semibold"
        >
          {STATS_UNAVAILABLE}
        </p>
      )}
      {stats.data &&
        (() => {
          const weeks = allWeeks(stats.data.weeks, start, end);
          const label = WEEK_METRICS.find((one) => one.value === metric)?.label ?? "";
          const current = weeks.at(-1);
          return (
            <>
              <Totals stats={stats.data} weeks={weeks} system={system} />
              <section aria-labelledby="par-semaine" className={SECTION}>
                <h2 id="par-semaine" className={TITLE}>
                  Par semaine
                </h2>
                <SelectField
                  label="Grandeur"
                  value={metric}
                  onChange={(event) => {
                    setMetric(event.target.value as WeekMetric);
                  }}
                >
                  {WEEK_METRICS.map((one) => (
                    <option key={one.value} value={one.value}>
                      {one.label}
                    </option>
                  ))}
                </SelectField>
                <BarChart
                  title={`${label} par semaine`}
                  bars={weeks.map((week) => ({
                    key: week.week,
                    label: SHORT_DAY.format(new Date(`${week.week}T12:00:00`)),
                    value: week[metric],
                    valueText: weekValue(week, metric, system),
                  }))}
                  summary={
                    current
                      ? `Cette semaine : ${weekValue(current, metric, system)}`
                      : "Aucune semaine sur la période."
                  }
                  columnLabel="Semaine du"
                  valueLabel={label}
                  skipEmptyRows
                />
              </section>
              <Calendar key={`${start}-${end}`} days={stats.data.days} start={start} end={end} />
              <Muscles muscles={stats.data.muscles} />
              <Exercises exercises={stats.data.exercises} />
            </>
          );
        })()}
    </div>
  );
}
