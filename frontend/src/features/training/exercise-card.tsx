"use client";

import { onlineManager } from "@tanstack/react-query";
import { useId, useState } from "react";

import type { Schemas } from "@/shared/api/client";
import { formatNumber, parseDecimal } from "@/shared/lib/number";
import { type UnitSystem } from "@/shared/lib/units";
import { Button } from "@/shared/ui/button";
import { ChoiceGroup } from "@/shared/ui/choice-group";

import { ExerciseImage } from "./exercise-image";
import { type ExerciseActions, ExerciseMenu } from "./exercise-menu";
import { RECORD_LABELS, recordValueText, setText } from "./format";
import {
  type Column,
  COLUMNS,
  distanceIsOptional,
  type ExerciseKind,
  type Measures,
  measuresOf,
  measuresToSet,
  columnHeaders,
  parseDuration,
} from "./set-columns";
import { platesText } from "./plates";
import { initialMeasures, plannedMeasures } from "./set-defaults";
import { DEFAULT_REST_SECONDS, type RestTimer } from "./use-rest-timer";
import { nextSet, useDeleteSet, useLastSets, useSaveSet } from "./use-sets";

type SetOut = Schemas["SetOut"];
type Item = Schemas["WorkoutExerciseDetailOut"];
type SetType = SetOut["set_type"];

const SET_TYPES: readonly { value: SetType; label: string }[] = [
  { value: "normal", label: "Normale" },
  { value: "warmup", label: "Échauffement" },
  { value: "drop", label: "Dégressive" },
  { value: "failure", label: "Jusqu’à l’échec" },
];
// Repère court dans la colonne « Série » : jamais la couleur seule (design system).
const TYPE_MARKS: Readonly<Record<Exclude<SetType, "normal">, string>> = {
  warmup: "É",
  drop: "D",
  failure: "X",
};
const RPE_OPTIONS = [7, 7.5, 8, 8.5, 9, 9.5].map((value) => ({
  value,
  label: formatNumber(value),
}));
const MAX_REPS = 1000;
const MAX_WEIGHT_KG = 1000;
const MAX_DURATION_S = 24 * 3600;

type Texts = Record<Column, string>;

function durationInput(minutes: number, seconds: number): string {
  return `${String(minutes)}:${String(seconds).padStart(2, "0")}`;
}

function textsOf(values: Measures, kind: ExerciseKind): Texts {
  return {
    weight: formatNumber(values.weight),
    reps: String(values.reps),
    duration: durationInput(values.minutes, values.seconds),
    // Distance facultative non notée : champ vide plutôt que « 0 ».
    distance:
      values.distance === 0 && distanceIsOptional(kind) ? "" : formatNumber(values.distance),
  };
}

/** Valeurs lues dans les champs, ou la première colonne fautive. */
function readTexts(texts: Texts, kind: ExerciseKind): { values: Measures } | { invalid: Column } {
  const columns = COLUMNS[kind];
  const weight = columns.includes("weight") ? parseDecimal(texts.weight) : 0;
  if (weight === null || weight > MAX_WEIGHT_KG) return { invalid: "weight" };
  const reps = columns.includes("reps") ? Number(texts.reps) : 1;
  if (!Number.isInteger(reps) || reps < 1 || reps > MAX_REPS) return { invalid: "reps" };
  const duration = columns.includes("duration") ? parseDuration(texts.duration) : 0;
  if (duration === null || duration > MAX_DURATION_S) return { invalid: "duration" };
  const distanceText = texts.distance.trim();
  const distance = !columns.includes("distance")
    ? 0
    : distanceText === "" && distanceIsOptional(kind)
      ? 0
      : parseDecimal(distanceText);
  if (distance === null) return { invalid: "distance" };
  return {
    values: {
      weight,
      reps,
      minutes: Math.floor(duration / 60),
      seconds: duration % 60,
      distance,
    },
  };
}

const FIELD_NAMES: Record<Column, string> = {
  weight: "charge",
  reps: "répétitions",
  duration: "durée",
  distance: "distance",
};

interface RowProps {
  number: number;
  kind: ExerciseKind;
  system: UnitSystem;
  initial: Measures;
  initialType: SetType;
  done?: SetOut;
  previous: string;
  onCheck: (values: Measures, setType: SetType, rpe: number | null) => void;
  onUncheck: () => void;
  onRemove?: () => void;
  onInvalid: (column: Column) => void;
}

/** Une ligne du tableau : série à faire (champs pré-remplis) ou faite (fond et case cochée). */
function SetRow({
  number,
  kind,
  system,
  initial,
  initialType,
  done,
  previous,
  onCheck,
  onUncheck,
  onRemove,
  onInvalid,
}: RowProps) {
  const [texts, setTexts] = useState<Texts>(() => textsOf(initial, kind));
  const [setType, setSetType] = useState<SetType>(initialType);
  const [rpe, setRpe] = useState<number | null>(done?.rpe ?? null);
  const [invalid, setInvalid] = useState<Column | null>(null);
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const columns = COLUMNS[kind];
  const label = columnHeaders(kind, system);
  const mark = setType === "normal" ? String(number) : TYPE_MARKS[setType];

  function submit(nextType = setType, nextRpe = rpe) {
    const read = readTexts(texts, kind);
    if ("invalid" in read) {
      setInvalid(read.invalid);
      onInvalid(read.invalid);
      return;
    }
    setInvalid(null);
    onCheck(read.values, nextType, nextRpe);
  }

  return (
    <>
      <tr className={done ? "bg-done" : undefined}>
        <td className="py-1 pr-1">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={detailsId}
            aria-label={`Série ${String(number)}${setType === "normal" ? "" : `, ${SET_TYPES.find((one) => one.value === setType)?.label.toLowerCase() ?? ""}`} : type et RPE`}
            className={[
              "rounded-control min-h-12 w-full min-w-10 font-bold type-value",
              setType === "warmup" ? "text-warmup" : "",
            ].join(" ")}
            onClick={() => {
              setOpen((value) => !value);
            }}
          >
            {mark}
          </button>
        </td>
        <td className="text-ink-muted px-1 text-sm [overflow-wrap:anywhere]">{previous}</td>
        {columns.map((column) => (
          <td key={column} className="px-1 py-1">
            <input
              aria-label={`${label[column]}, série ${String(number)}`}
              aria-invalid={invalid === column ? true : undefined}
              inputMode={column === "reps" ? "numeric" : column === "duration" ? "text" : "decimal"}
              placeholder={column === "duration" ? "0:00" : undefined}
              value={texts[column]}
              className={[
                "rounded-control bg-surface-raised text-ink min-h-12 w-full min-w-0 border px-2 text-center text-[17px] font-bold tabular-nums",
                invalid === column ? "border-danger" : "border-transparent",
              ].join(" ")}
              onChange={(event) => {
                setTexts((current) => ({ ...current, [column]: event.target.value }));
              }}
              onBlur={() => {
                // Série faite corrigée : réenregistrée sous le même identifiant (ADR 0003).
                if (done && texts[column] !== textsOf(initial, kind)[column]) submit();
              }}
            />
          </td>
        ))}
        <td className="py-1 pl-1">
          <button
            type="button"
            aria-pressed={Boolean(done)}
            aria-label={
              done
                ? `Série ${String(number)} faite : annuler`
                : `Valider la série ${String(number)}`
            }
            className={[
              "rounded-control flex size-12 items-center justify-center border-2",
              done ? "bg-accent border-accent text-on-accent" : "border-line text-ink-muted",
            ].join(" ")}
            onClick={() => {
              if (done) onUncheck();
              else submit();
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-6 fill-none stroke-current stroke-3"
            >
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </button>
        </td>
      </tr>
      <tr id={detailsId} hidden={!open}>
        <td colSpan={columns.length + 3} className="px-1 pt-2 pb-4">
          <div className="flex flex-col gap-4">
            {/* Barre chargée : les disques de chaque côté pour la charge saisie. */}
            {kind === "weight_reps" && (
              <p className="text-ink-muted text-sm">
                {platesText(parseDecimal(texts.weight) ?? 0, system)}
              </p>
            )}
            <ChoiceGroup
              legend={`Type de la série ${String(number)}`}
              layout="column"
              options={SET_TYPES}
              value={setType}
              onChange={(value) => {
                setSetType(value);
                if (done) submit(value);
              }}
            />
            <ChoiceGroup
              legend={`Effort ressenti (RPE) de la série ${String(number)}, facultatif`}
              options={RPE_OPTIONS}
              value={rpe ?? undefined}
              onChange={(value) => {
                setRpe(value);
                if (done) submit(setType, value);
              }}
            />
            {(done ?? onRemove) && (
              <Button
                variant="danger"
                className="self-start"
                onClick={() => {
                  setOpen(false);
                  if (done) onUncheck();
                  else onRemove?.();
                }}
              >
                {done
                  ? `Supprimer la série ${String(number)}`
                  : `Retirer la ligne ${String(number)}`}
              </Button>
            )}
          </div>
        </td>
      </tr>
    </>
  );
}

/**
 * Carte d'un exercice de la séance (« Magnésie ») : un tableau des séries, faites puis à
 * faire, avec la série de la dernière fois à la même place. Une série se valide d'un appui sur
 * sa coche ; décocher la supprime. Les lignes à faire viennent des séries prévues de la
 * routine, sinon d'une ligne pré-remplie.
 */
export function ExerciseCard({
  workoutId,
  item,
  system,
  timer,
  onAnnounce,
  defaultRest,
  actions,
}: {
  workoutId: string;
  item: Item;
  system: UnitSystem;
  timer: RestTimer;
  onAnnounce: (message: string) => void;
  /** Repos du profil, quand l'exercice n'a pas le sien. */
  defaultRest?: number;
  /** Options de l'exercice (absentes : carte en lecture de séries seulement). */
  actions?: ExerciseActions;
}) {
  const lastSets = useLastSets(item.exercise_id, workoutId);
  const save = useSaveSet(workoutId);
  const remove = useDeleteSet(workoutId);
  const kind = item.exercise_kind;
  const sets = item.sets.toSorted((a, b) => a.position - b.position);
  const [wanted, setWanted] = useState(0);
  const total = Math.max(
    item.planned_sets.length,
    sets.length + (sets.length === 0 ? 1 : 0),
    wanted,
  );
  const last = lastSets.data ?? [];
  const suggestion = lastSets.isPending ? null : initialMeasures(item, last, system);
  const headingId = useId();
  const label = columnHeaders(kind, system);
  const columns = COLUMNS[kind];
  const offline = () => !onlineManager.isOnline();

  function previousText(index: number): string {
    const one = last.at(index);
    return one ? setText(one, system) : "—";
  }

  function check(
    number: number,
    done: SetOut | undefined,
    values: Measures,
    setType: SetType,
    rpe: number | null,
  ) {
    const { id, position } = done ? { id: done.id, position: done.position } : nextSet(item);
    onAnnounce("");
    setWanted(total);
    save.mutate(
      {
        id,
        position,
        set: {
          workoutExerciseId: item.id,
          ...measuresToSet(values, kind, system),
          rpe,
          isWarmup: setType === "warmup",
          setType,
          performedAt: done?.performed_at,
        },
      },
      {
        onSuccess: (saved) => {
          const records = saved.records.map(
            (record) => `${RECORD_LABELS[record.kind]} ${recordValueText(record, system)}`,
          );
          const verb = done ? "modifiée" : "validée";
          onAnnounce(
            `Série ${String(number)} ${verb}.${records.length > 0 ? ` Nouveau record : ${records.join(", ")}.` : ""}`,
          );
        },
      },
    );
    if (offline()) {
      onAnnounce(`Série ${String(number)} gardée sur cet appareil, envoi au retour du réseau.`);
    }
    // Le repos commence à la validation, sans attendre la réponse de l'API.
    if (!done) timer.start(item.rest_seconds ?? defaultRest);
  }

  function uncheck(number: number, done: SetOut) {
    onAnnounce("");
    setWanted(total);
    remove.mutate(done, {
      onSuccess: () => {
        onAnnounce(`Série ${String(number)} supprimée.`);
      },
    });
    if (offline()) onAnnounce(`Série ${String(number)} supprimée sur cet appareil.`);
  }

  return (
    <section
      aria-labelledby={headingId}
      className="bg-surface flex flex-col gap-3 rounded-[14px] p-3"
    >
      <div className="flex flex-wrap items-center gap-3">
        <ExerciseImage image={item.exercise_image} category={item.exercise_category} size="thumb" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2
            id={headingId}
            lang={item.exercise_name_language}
            className="text-[19px] leading-tight font-bold"
          >
            {item.exercise_name}
          </h2>
          {item.superset !== null && (
            <p className="text-accent-ink text-sm font-semibold">{`Superset ${String(item.superset)}`}</p>
          )}
        </div>
        {actions && (
          <ExerciseMenu
            item={item}
            defaultRest={defaultRest ?? DEFAULT_REST_SECONDS}
            actions={actions}
            onAnnounce={onAnnounce}
            system={system}
          />
        )}
      </div>
      {item.note && <p className="text-ink-muted text-sm whitespace-pre-line">{item.note}</p>}
      {/* Charge prévue par la routine (ou la séance copiée) : elle prime sur la suggestion. */}
      {suggestion?.reason &&
        sets.length === 0 &&
        item.planned_sets.every((one) => one.weight_kg === null) && (
          <p className="text-ink-muted text-sm">{suggestion.reason}</p>
        )}
      {lastSets.isPending ? (
        <p className="text-ink-muted text-sm">Recherche de la dernière fois…</p>
      ) : (
        <table className="w-full table-fixed border-collapse text-left">
          <caption className="sr-only">{`Séries : ${item.exercise_name}`}</caption>
          <colgroup>
            <col className="w-12" />
            <col />
            {columns.map((column) => (
              <col key={column} className={column === "reps" ? "w-16" : "w-20"} />
            ))}
            <col className="w-14" />
          </colgroup>
          <thead className="text-ink-muted text-xs font-semibold">
            <tr>
              <th scope="col" className="pb-1 text-center font-semibold">
                Série
              </th>
              <th scope="col" className="px-1 pb-1 font-semibold">
                Précédent
              </th>
              {columns.map((column) => (
                <th key={column} scope="col" className="px-1 pb-1 text-center font-semibold">
                  {label[column]}
                </th>
              ))}
              <th scope="col" className="pb-1 text-center font-semibold">
                <span className="sr-only">Fait</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: total }, (_, index) => {
              const done = sets.at(index);
              const number = index + 1;
              const planned = item.planned_sets.at(index);
              const base = suggestion?.values;
              if (!base) return null;
              return (
                <SetRow
                  key={done?.id ?? `a-faire-${String(index)}`}
                  number={number}
                  kind={kind}
                  system={system}
                  initial={
                    done
                      ? measuresOf(done, kind, system, base)
                      : plannedMeasures(planned, kind, system, base)
                  }
                  initialType={done?.set_type ?? planned?.set_type ?? "normal"}
                  done={done}
                  previous={previousText(index)}
                  onCheck={(values, setType, rpe) => {
                    check(number, done, values, setType, rpe);
                  }}
                  onUncheck={() => {
                    if (done) uncheck(number, done);
                  }}
                  onRemove={
                    // Seule la dernière ligne ajoutée à la main se retire (pas une série prévue).
                    index === total - 1 &&
                    index >= sets.length &&
                    total > Math.max(item.planned_sets.length, sets.length, 1)
                      ? () => {
                          setWanted(total - 1);
                        }
                      : undefined
                  }
                  onInvalid={(column) => {
                    onAnnounce("");
                    onAnnounce(`Série ${String(number)} : ${FIELD_NAMES[column]} à corriger.`);
                  }}
                />
              );
            })}
          </tbody>
        </table>
      )}
      <Button
        block
        onClick={() => {
          setWanted(total + 1);
        }}
      >
        Ajouter une série
      </Button>
    </section>
  );
}
