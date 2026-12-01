"use client";

import Link from "next/link";
import { useState } from "react";

import type { Schemas } from "@/shared/api/client";
import { formatNumber } from "@/shared/lib/number";
import type { UnitSystem } from "@/shared/lib/units";
import { BarChart } from "@/shared/ui/bar-chart";
import { Button } from "@/shared/ui/button";
import { SelectField } from "@/shared/ui/select-field";

import {
  type Metric,
  METRICS,
  METRICS_BY_KIND,
  metricValue,
  type OneRmFormula,
} from "./exercise-metrics";
import { distanceText, effortDurationText, setLine, weightText } from "./format";
import type { ExerciseKind } from "./set-columns";
import { useExerciseHistory } from "./use-exercise";

type Session = Schemas["ExerciseSessionOut"];

export const PROGRESS_UNAVAILABLE = "Historique indisponible. Réessayez dans un instant.";
export const NO_SESSION =
  "Aucune séance avec cet exercice pour l’instant : sa progression apparaîtra ici.";
// Séances montrées sur le graphique : les plus récentes, lisibles sur un téléphone.
const CHARTED = 20;
const SHORT_DAY = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
const LONG_DAY = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** Valeur écrite d'une grandeur : « 82,5 kg », « 12 reps », « 25:00 », « 5 km ». */
export function metricText(metric: Metric, value: number, system: UnitSystem): string {
  switch (METRICS[metric].unit) {
    case "kg":
      return weightText(Math.round(value * 10) / 10, system);
    case "reps":
      return `${formatNumber(value)} reps`;
    case "seconds":
      return effortDurationText(Math.round(value));
    case "meters":
      return distanceText(Math.round(value));
  }
}

function Failure() {
  return (
    <p role="alert" className="rounded-control border-danger text-danger border p-4 font-semibold">
      {PROGRESS_UNAVAILABLE}
    </p>
  );
}

/** Onglet Résumé : une grandeur au choix, par séance, en histogramme et en tableau. */
export function ExerciseSummary({
  id,
  kind,
  system,
  formula,
}: {
  id: string;
  kind: ExerciseKind;
  system: UnitSystem;
  formula: OneRmFormula;
}) {
  const history = useExerciseHistory(id);
  const choices = METRICS_BY_KIND[kind];
  const [metric, setMetric] = useState<Metric>(choices[0] ?? "heaviest");

  if (history.isPending) return <p className="text-ink-muted">Chargement de la progression…</p>;
  if (history.isError) return <Failure />;
  const sessions = history.data.pages.flatMap((page) => page.items);
  if (sessions.length === 0) return <p className="text-ink-muted">{NO_SESSION}</p>;

  const bars = sessions
    .slice(0, CHARTED)
    .toReversed()
    .flatMap((session) => {
      const value = metricValue(metric, session.sets, formula);
      return value === null
        ? []
        : [
            {
              key: session.workout_id,
              label: SHORT_DAY.format(new Date(session.started_at)),
              value,
              valueText: metricText(metric, value, system),
            },
          ];
    });
  const best = bars.reduce<number | null>(
    (top, bar) => (top === null || bar.value > top ? bar.value : top),
    null,
  );
  const last = bars.at(-1);
  const summary =
    last && best !== null
      ? `${last.valueText} la dernière fois, meilleur ${metricText(metric, best, system)}`
      : "Pas de valeur pour cette grandeur sur les dernières séances.";

  return (
    <>
      {choices.length > 1 && (
        <SelectField
          label="Grandeur suivie"
          value={metric}
          onChange={(event) => {
            setMetric(event.target.value as Metric);
          }}
        >
          {choices.map((value) => (
            <option key={value} value={value}>
              {METRICS[value].label}
            </option>
          ))}
        </SelectField>
      )}
      <BarChart
        title={`${METRICS[metric].label} par séance`}
        bars={bars}
        summary={summary}
        columnLabel="Séance du"
        valueLabel={METRICS[metric].label}
      />
    </>
  );
}

function SessionItem({ session, system }: { session: Session; system: UnitSystem }) {
  return (
    <li className="border-line-subtle flex flex-col gap-1 border-b py-3">
      <Link
        href={`/seance/${session.workout_id}`}
        className="self-start font-bold underline-offset-4 first-letter:uppercase hover:underline"
      >
        {session.workout_name || LONG_DAY.format(new Date(session.started_at))}
      </Link>
      {session.workout_name && (
        <span className="text-ink-muted text-sm first-letter:uppercase">
          {LONG_DAY.format(new Date(session.started_at))}
        </span>
      )}
      <ol className="flex flex-col gap-0.5 [font-variant-numeric:tabular-nums]">
        {session.sets.map((one, index) => (
          <li key={one.id}>{setLine(one, index + 1, system)}</li>
        ))}
      </ol>
    </li>
  );
}

/** Onglet Historique : chaque séance avec ses séries, la plus récente d'abord. */
export function ExerciseHistory({ id, system }: { id: string; system: UnitSystem }) {
  const history = useExerciseHistory(id);

  if (history.isPending) return <p className="text-ink-muted">Chargement de l’historique…</p>;
  if (history.isError) return <Failure />;
  const sessions = history.data.pages.flatMap((page) => page.items);
  if (sessions.length === 0) return <p className="text-ink-muted">{NO_SESSION}</p>;

  return (
    <>
      <ol aria-label="Séances avec cet exercice" className="border-line-subtle border-t">
        {sessions.map((session) => (
          <SessionItem key={session.workout_id} session={session} system={system} />
        ))}
      </ol>
      {history.hasNextPage && (
        <Button
          disabled={history.isFetchingNextPage}
          onClick={() => {
            void history.fetchNextPage();
          }}
        >
          {history.isFetchingNextPage ? "Chargement…" : "Afficher plus de séances"}
        </Button>
      )}
    </>
  );
}
