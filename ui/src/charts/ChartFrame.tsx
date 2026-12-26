import type { ReactNode } from "react";
import { Glossed } from "#src/Glossed.tsx";

/** A series drawn in a chart and listed in its table. */
export interface Series<Row> {
  readonly key: keyof Row & string;
  readonly label: string;
  /** A CSS colour, normally one of the --series-N custom properties. */
  readonly colour: string;
}

/** A column in the table that adds up some of the series, row by row. */
export interface Total<Row> {
  readonly label: string;
  readonly keys: readonly (keyof Row & string)[];
}

interface ChartFrameProps<Row> {
  readonly title: ReactNode;
  /** Added to each column heading. Leave out when `format` already shows it, as £ does. */
  readonly unit?: string;
  readonly rows: readonly Row[];
  /** The field that names each row, such as the month, and its column heading. */
  readonly labelKey: keyof Row & string;
  readonly labelHeading: string;
  readonly series: readonly Series<Row>[];
  readonly format: (value: number) => string;
  /** Total columns after the series, each summing some of them; one summing a single series is left out. */
  readonly totals?: readonly Total<Row>[];
  /** Settings of the chart's own, between its heading and the plot. */
  readonly controls?: ReactNode;
  readonly children: ReactNode;
}

/** A chart with its heading, and the same numbers as a table for anyone who cannot use the chart. */
export function ChartFrame<Row>({
  title,
  unit,
  rows,
  labelKey,
  labelHeading,
  series,
  format,
  totals = [],
  controls,
  children,
}: ChartFrameProps<Row>) {
  const shownTotals = totals.filter((total) => total.keys.length > 1);
  return (
    <figure className="chart">
      <figcaption>
        <h3>{title}</h3>
      </figcaption>
      {controls}
      <div className="plot">{children}</div>
      <details>
        <summary>Show as a table</summary>
        {/* On a phone the table scrolls sideways inside this, with the month held at the left. */}
        <div className="chart-table">
          <table>
            <thead>
              <tr>
                <th scope="col">{labelHeading}</th>
                {series.map((entry) => (
                  <th key={entry.key} scope="col" className="number">
                    <Heading label={entry.label} unit={unit} />
                  </th>
                ))}
                {shownTotals.map((total) => (
                  <th key={total.label} scope="col" className="number">
                    <Heading label={total.label} unit={unit} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={String(row[labelKey])}>
                  <th scope="row">{String(row[labelKey])}</th>
                  {series.map((entry) => (
                    <td key={entry.key} className="number">
                      {format(row[entry.key] as number)}
                    </td>
                  ))}
                  {shownTotals.map((total) => (
                    <td key={total.label} className="number total">
                      {format(total.keys.reduce((sum, key) => sum + (row[key] as number), 0))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function Heading({ label, unit }: { readonly label: string; readonly unit: string | undefined }) {
  return unit === undefined ? (
    <Glossed>{label}</Glossed>
  ) : (
    <>
      <Glossed>{label}</Glossed>, <Glossed>{unit}</Glossed>
    </>
  );
}
