import type { ReactNode } from "react";

/** A series drawn in a chart and listed in its table. */
export interface Series<Row> {
  readonly key: keyof Row & string;
  readonly label: string;
  /** A CSS colour, normally one of the --series-N custom properties. */
  readonly colour: string;
}

interface ChartFrameProps<Row extends { readonly month: string }> {
  readonly title: ReactNode;
  readonly unit: string;
  readonly rows: readonly Row[];
  readonly series: readonly Series<Row>[];
  readonly format: (value: number) => string;
  readonly children: ReactNode;
}

/** A chart with its heading, and the same numbers as a table for anyone who cannot use the chart. */
export function ChartFrame<Row extends { readonly month: string }>({
  title,
  unit,
  rows,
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
        <table>
          <thead>
            <tr>
              <th scope="col">Month</th>
              {series.map((entry) => (
                <th key={entry.key} scope="col" className="number">
                  {entry.label}, {unit}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.month}>
                <th scope="row">{row.month}</th>
                {series.map((entry) => (
                  <td key={entry.key} className="number">
                    {format(row[entry.key] as number)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** Shared look for axes, grid and tooltip, so every chart reads the same way. */
export const AXIS_PROPS = {
  stroke: "var(--chart-axis)",
  tick: { fill: "var(--text-secondary)", fontSize: 12 },
  tickLine: false,
} as const;

export const GRID_PROPS = { stroke: "var(--chart-grid)", vertical: false } as const;

export const TOOLTIP_PROPS = {
  contentStyle: {
    background: "var(--surface)",
    border: "1px solid var(--chart-border)",
    borderRadius: 6,
    color: "var(--text-primary)",
  },
  cursor: { fill: "var(--chart-hover)" },
} as const;

/** Keep legend entries in drawing order (bottom of each stack first) rather than alphabetical. */
export const LEGEND_PROPS = { itemSorter: null } as const;

/** Wide enough to read, narrow enough to leave gaps between months. */
export const MAX_BAR_WIDTH = 40;

export const CHART_HEIGHT = 280;
