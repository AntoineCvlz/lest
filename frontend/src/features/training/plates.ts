import { formatNumber } from "@/shared/lib/number";
import type { UnitSystem } from "@/shared/lib/units";

/** Barre olympique et disques courants en salle, dans l'unité d'affichage. */
const BAR: Readonly<Record<UnitSystem, number>> = { metric: 20, imperial: 45 };
const PLATES: Readonly<Record<UnitSystem, readonly number[]>> = {
  metric: [25, 20, 15, 10, 5, 2.5, 1.25],
  imperial: [45, 35, 25, 10, 5, 2.5],
};

/**
 * Disques à mettre de chaque côté de la barre pour une charge totale (unité d'affichage), du
 * plus lourd au plus léger, et le reste impossible à charger (`null` sous le poids de la barre).
 * Calcul en centièmes : pas d'erreur d'arrondi sur 2,5 et 1,25.
 */
export function platesPerSide(
  total: number,
  system: UnitSystem,
): { plates: number[]; remainder: number } | null {
  const bar = BAR[system];
  if (!Number.isFinite(total) || total < bar) return null;
  let side = Math.round(((total - bar) / 2) * 100);
  const plates: number[] = [];
  for (const plate of PLATES[system]) {
    const cents = Math.round(plate * 100);
    while (side >= cents) {
      plates.push(plate);
      side -= cents;
    }
  }
  return { plates, remainder: (side * 2) / 100 };
}

/** « Par côté : 20 + 10 + 2,5 (barre de 20 kg) », ou ce qui empêche de charger la barre. */
export function platesText(total: number, system: UnitSystem): string {
  const unit = system === "metric" ? "kg" : "lb";
  const bar = `barre de ${formatNumber(BAR[system])} ${unit}`;
  const result = platesPerSide(total, system);
  if (!result) return `Charge sous le poids de la barre (${bar}).`;
  if (result.plates.length === 0 && result.remainder === 0) return `Barre seule (${bar}).`;
  const side = result.plates.map((plate) => formatNumber(plate)).join(" + ");
  const rest =
    result.remainder > 0 ? `, ${formatNumber(result.remainder)} ${unit} impossibles à charger` : "";
  return `Par côté : ${side || "aucun disque"} (${bar})${rest}.`;
}

// Paliers d'échauffement courants : part de la charge de travail et répétitions.
const WARMUP_STEPS: readonly [number, number][] = [
  [0.5, 5],
  [0.7, 3],
  [0.85, 2],
];
// Plus petit écart chargeable : deux petits disques (2 × 1,25 kg, 2 × 2,5 lb).
const STEP: Readonly<Record<UnitSystem, number>> = { metric: 2.5, imperial: 5 };

/**
 * Séries d'échauffement proposées pour une charge de travail (unité d'affichage) : la barre seule
 * pour 10, puis des paliers arrondis à une charge chargeable, au-dessus de la barre et sous la
 * charge de travail. Vide si la charge de travail ne dépasse pas la barre.
 */
export function warmupSets(work: number, system: UnitSystem): { weight: number; reps: number }[] {
  const bar = BAR[system];
  if (!(work > bar)) return [];
  const sets = [{ weight: bar, reps: 10 }];
  for (const [share, reps] of WARMUP_STEPS) {
    const weight = Math.round((work * share) / STEP[system]) * STEP[system];
    const previous = sets.at(-1)?.weight ?? bar;
    if (weight > previous && weight < work) sets.push({ weight, reps });
  }
  return sets;
}

/** « Échauffement proposé : barre × 10, 40 kg × 5, 57,5 kg × 3, 70 kg × 2 ». */
export function warmupText(work: number, system: UnitSystem): string | null {
  const unit = system === "metric" ? "kg" : "lb";
  const sets = warmupSets(work, system);
  if (sets.length === 0) return null;
  const parts = sets.map((one, index) =>
    index === 0
      ? `barre × ${String(one.reps)}`
      : `${formatNumber(one.weight)} ${unit} × ${String(one.reps)}`,
  );
  return `Échauffement proposé avant ${formatNumber(work)} ${unit} : ${parts.join(", ")}.`;
}
