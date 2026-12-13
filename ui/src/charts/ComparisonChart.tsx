import type { BaselineComparison } from "@rtn/domain";
import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatWholePounds, formatWhole } from "#src/format.ts";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import { AXIS_PROPS, GRID_PROPS, LEGEND_PROPS, TOOLTIP_PROPS } from "./chart-style.ts";
import { type FuelRow, carbonBySetup, costBySetup } from "./comparison.ts";

const FUELS: Series<FuelRow>[] = [
  { key: "electricity", label: "Electricity", colour: "var(--series-1)" },
  { key: "gas", label: "Gas", colour: "var(--series-2)" },
  { key: "petrol", label: "Petrol", colour: "var(--series-3)" },
];

const HEIGHT = 240;
const BAR_WIDTH = 72;

interface SetupChartProps {
  readonly title: string;
  readonly unit?: string;
  readonly rows: FuelRow[];
  /** For the tooltip, with its unit. */
  readonly format: (value: number) => string;
  /** For the table, whose headings carry the unit. */
  readonly tableFormat?: (value: number) => string;
  readonly tick: (value: number) => string;
}

/** One stacked bar per setup, split by fuel. Electricity can be below zero when export earns more than imports cost. */
function SetupChart({ title, unit, rows, format, tableFormat = format, tick }: SetupChartProps) {
  const fuels = FUELS.filter((fuel) => rows.some((row) => row[fuel.key] !== 0));
  return (
    <ChartFrame
      title={title}
      unit={unit}
      rows={rows}
      labelKey="setup"
      labelHeading="Setup"
      series={fuels}
      format={tableFormat}
    >
      <ResponsiveContainer width="100%" height={HEIGHT}>
        <BarChart
          data={rows}
          stackOffset="sign"
          maxBarSize={BAR_WIDTH}
          margin={{ top: 8, right: 8, left: 8, bottom: 0 }}
        >
          <CartesianGrid {...GRID_PROPS} />
          <XAxis dataKey="setup" {...AXIS_PROPS} />
          <YAxis {...AXIS_PROPS} tickFormatter={tick} width={64} />
          <Tooltip {...TOOLTIP_PROPS} formatter={(value) => format(Number(value))} />
          <Legend {...LEGEND_PROPS} />
          {fuels.map((fuel) => (
            <Bar
              key={fuel.key}
              dataKey={fuel.key}
              name={fuel.label}
              stackId="fuel"
              fill={fuel.colour}
              stroke="var(--surface)"
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/** A year's whole-home cost or carbon, against the baseline: heating with gas and driving on petrol. */
export function ComparisonChart({
  comparison,
  measure,
  beside,
}: {
  readonly comparison: BaselineComparison;
  readonly measure: "cost" | "carbon";
  /** A chart to its right on a wide screen, and below it on a phone. */
  readonly beside?: ReactNode;
}) {
  return (
    <div className="comparison">
      <div className="comparison-charts">
        {measure === "cost" ? (
          <SetupChart
            title="Net energy expenditure per year"
            rows={costBySetup(comparison)}
            format={formatWholePounds}
            tick={(value) => `£${formatWhole(value)}`}
          />
        ) : (
          <SetupChart
            title="Carbon emissions per year"
            unit="kgCO2e"
            rows={carbonBySetup(comparison)}
            format={(value) => `${formatWhole(value)} kgCO₂e`}
            tableFormat={formatWhole}
            tick={formatWhole}
          />
        )}
        {beside}
      </div>
    </div>
  );
}
