import { useId } from "react";

export interface Bar {
  /** Clé stable (date ISO…). */
  key: string;
  /** Libellé de la ligne du tableau (« 3 nov. »). */
  label: string;
  value: number;
  /** Valeur écrite (« 82,5 kg »), au tableau et en légende. */
  valueText: string;
}

const WIDTH = 320;
const HEIGHT = 120;

/**
 * Histogramme en SVG maison (CLAUDE.md : sans dépendance), toujours doublé de son tableau :
 * le graphique est une image décrite, les valeurs se lisent dans le tableau (WCAG 1.1.1). Une
 * seule série, à l'encre ; la dernière barre plus foncée. Tableau `table-fixed`, jamais de
 * région défilante.
 */
export function BarChart({
  title,
  bars,
  summary,
  columnLabel,
  valueLabel,
  skipEmptyRows = false,
}: {
  /** Ce que montre le graphique (« Charge max par séance »). */
  title: string;
  /** Du plus ancien au plus récent. */
  bars: readonly Bar[];
  /** Phrase-résumé lue en légende (« 82,5 kg la dernière fois, record 85 kg »). */
  summary: string;
  /** En-tête de la colonne des libellés (« Séance du »). */
  columnLabel: string;
  /** En-tête de la colonne des valeurs (« Charge max »). */
  valueLabel: string;
  /** Tableau sans les barres à zéro (une année de semaines vides serait illisible). */
  skipEmptyRows?: boolean;
}) {
  const id = useId();
  const highest = Math.max(0, ...bars.map((bar) => bar.value));
  const slot = WIDTH / Math.max(1, bars.length);
  const top = bars.reduce<Bar | null>(
    (best, bar) => (best && best.value >= bar.value ? best : bar),
    null,
  );

  return (
    <div className="flex flex-col gap-4">
      <figure className="flex flex-col gap-3">
        <figcaption className="flex flex-col gap-1">
          <span className="font-semibold">{title}</span>
          <span className="text-ink-muted text-sm">{summary}</span>
        </figcaption>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1">
          <div
            aria-hidden="true"
            className="text-ink-muted flex flex-col justify-between text-right text-sm tabular-nums"
          >
            <span>{top?.valueText ?? ""}</span>
            <span>0</span>
          </div>
          <svg
            role="img"
            aria-label={`${title}, détaillé dans le tableau qui suit`}
            aria-describedby={`${id}-tableau`}
            viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
            preserveAspectRatio="none"
            className="border-line h-32 w-full border-b"
          >
            {bars.map((bar, index) => {
              const height = highest > 0 ? (bar.value / highest) * HEIGHT : 0;
              return (
                <rect
                  key={bar.key}
                  x={index * slot + slot * 0.2}
                  y={HEIGHT - height}
                  width={slot * 0.6}
                  height={height}
                  className={index === bars.length - 1 ? "fill-ink" : "fill-ink-muted"}
                />
              );
            })}
          </svg>
          <span aria-hidden="true" />
          <div aria-hidden="true" className="text-ink-muted flex justify-between text-sm">
            <span>{bars[0]?.label ?? ""}</span>
            <span>{bars.length > 1 ? (bars.at(-1)?.label ?? "") : ""}</span>
          </div>
        </div>
      </figure>
      <table className="w-full table-fixed text-left text-sm tabular-nums [overflow-wrap:anywhere]">
        <caption
          id={`${id}-tableau`}
          className="text-ink-muted mb-2 text-left text-sm font-semibold"
        >
          {skipEmptyRows
            ? "Détail sans les valeurs nulles, le plus récent d’abord"
            : "Détail, le plus récent d’abord"}
        </caption>
        <thead>
          <tr className="border-line-subtle border-b">
            <th scope="col" className="py-2 pr-3 font-semibold">
              {columnLabel}
            </th>
            <th scope="col" className="py-2 text-right font-semibold">
              {valueLabel}
            </th>
          </tr>
        </thead>
        <tbody>
          {bars
            .filter((bar) => !skipEmptyRows || bar.value > 0)
            .toReversed()
            .map((bar) => (
              <tr key={bar.key} className="border-line-subtle border-b">
                <th scope="row" className="py-2 pr-3 font-semibold">
                  {bar.label}
                </th>
                <td className="py-2 text-right">{bar.valueText}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
