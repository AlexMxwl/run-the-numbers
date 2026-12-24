import { Glossed } from "../Glossed.tsx";
import { type ValueView, formatAmount, formatNumber, unitAfter } from "./sources.ts";

/** A value written out: as text, a small chart that opens its numbers, or a table of tariff bands. */
export function ValueCell({ view, unit }: { readonly view: ValueView; readonly unit?: string }) {
  const after = unitAfter(unit);
  const unitText = after && (
    <span className="unit">
      {" "}
      <Glossed>{after}</Glossed>
    </span>
  );
  switch (view.kind) {
    case "text":
      return (
        <span className="value">
          {view.text}
          {unitText}
        </span>
      );
    case "series":
      return (
        <details className="series">
          <summary>
            <Sparkline values={view.values} />
            <span>
              {view.values.length} values, {formatAmount(view.range[0], unit)} to{" "}
              {formatAmount(view.range[1], unit)}
              {unitText}
            </span>
          </summary>
          <p className="series-values">
            {view.values.map((value) => formatAmount(value, unit)).join(", ")}
          </p>
        </details>
      );
    case "bands":
      return (
        <table className="bands">
          <caption className="visually-hidden">Rates from each time of day{unitText}</caption>
          <tbody>
            {view.bands.map((band) => (
              <tr key={band.start}>
                <th scope="row">From {band.start}</th>
                <td className="number">
                  {formatNumber(band.pencePerKWh)}
                  {unitText}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      );
  }
}

const SPARK_WIDTH = 96;
const SPARK_HEIGHT = 24;

/** A series' shape at a glance; the numbers themselves are in the list it opens. */
function Sparkline({ values }: { readonly values: readonly number[] }) {
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values
    .map((value, i) => {
      const x = (i / Math.max(1, values.length - 1)) * SPARK_WIDTH;
      const y = SPARK_HEIGHT - 2 - ((value - min) / span) * (SPARK_HEIGHT - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      className="sparkline"
      width={SPARK_WIDTH}
      height={SPARK_HEIGHT}
      viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
      aria-hidden="true"
    >
      <polyline points={points} />
    </svg>
  );
}
