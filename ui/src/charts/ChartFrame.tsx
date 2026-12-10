import type { ReactNode } from "react";
import { Subscripted } from "#src/Subscripted.tsx";

/** A series drawn in a chart and listed in its table. */
export interface Series<Row> {
  readonly key: keyof Row & string;
  readonly label: string;
  /** A CSS colour, normally one of the --series-N custom properties. */
  readonly colour: string;
}

interface ChartFrameProps<Row> {
  readonly title: ReactNode;
  readonly unit: string;
  readonly rows: readonly Row[];
  /** The field that names each row, such as the month, and its column heading. */
  readonly labelKey: keyof Row & string;
  readonly labelHeading: string;
  readonly series: readonly Series<Row>[];
  readonly format: (value: number) => string;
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
  children,
}: ChartFrameProps<Row>) {
  return (
    <figure className="chart">
      <figcaption>
        <h3>{title}</h3>
      </figcaption>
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
                    {entry.label}, <Subscripted text={unit} />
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
