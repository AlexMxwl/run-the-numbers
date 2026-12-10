import type { BaselineComparison } from "@rtn/domain";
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
import { formatPounds, formatWhole } from "#src/format.ts";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import { AXIS_PROPS, GRID_PROPS, LEGEND_PROPS, TOOLTIP_PROPS } from "./chart-style.ts";
import { type FuelRow, carbonBySetup, costBySetup } from "./comparison.ts";
import { Subscripted } from "#src/Subscripted.tsx";

const FUELS: Series<FuelRow>[] = [
  { key: "electricity", label: "Electricity", colour: "var(--series-1)" },
  { key: "gas", label: "Gas", colour: "var(--series-2)" },
  { key: "petrol", label: "Petrol", colour: "var(--series-3)" },
];

const HEIGHT = 240;
const BAR_WIDTH = 72;

interface SetupChartProps {
  readonly title: string;
  readonly unit: string;
  readonly rows: FuelRow[];
  readonly format: (value: number) => string;
  readonly tick: (value: number) => string;
}

/** One stacked bar per setup, split by fuel. Electricity can be below zero when export earns more than imports cost. */
function SetupChart({ title, unit, rows, format, tick }: SetupChartProps) {
  const fuels = FUELS.filter((fuel) => rows.some((row) => row[fuel.key] !== 0));
  return (
    <ChartFrame
      title={title}
      unit={unit}
      rows={rows}
      labelKey="setup"
      labelHeading="Setup"
      series={fuels}
      format={format}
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

/** A year's whole-home cost and carbon, against the baseline: heating with gas and driving on petrol. */
export function ComparisonChart({ comparison }: { readonly comparison: BaselineComparison }) {
  const saving = comparison.savingPence / 100;
  const savedKg = comparison.carbonSavedKg;
  const cheaper =
    saving >= 0
      ? `${formatPounds(saving)} a year cheaper`
      : `${formatPounds(-saving)} a year dearer`;
  const cleaner =
    savedKg >= 0 ? `${formatWhole(savedKg)} kgCO2e less` : `${formatWhole(-savedKg)} kgCO2e more`;
  return (
    <div className="comparison">
      <h3 className="comparison-heading">
        <Subscripted text={`Against the baseline: ${cheaper}, ${cleaner}`} />
      </h3>
      <div className="comparison-charts">
        <SetupChart
          title="Whole-home cost a year"
          unit="£"
          rows={costBySetup(comparison)}
          format={formatPounds}
          tick={(value) => `£${formatWhole(value)}`}
        />
        <SetupChart
          title="Whole-home carbon a year"
          unit="kgCO2e"
          rows={carbonBySetup(comparison)}
          format={(value) => `${formatWhole(value)} kgCO₂e`}
          tick={formatWhole}
        />
      </div>
    </div>
  );
}
