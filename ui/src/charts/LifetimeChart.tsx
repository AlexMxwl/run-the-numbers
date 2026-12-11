import type { CostBreakdown, CostLine, LifetimeCosts } from "@rtn/domain";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatWholePounds } from "#src/format.ts";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import { AXIS_PROPS, GRID_PROPS, LEGEND_PROPS, TOOLTIP_PROPS } from "./chart-style.ts";

/** Each line of the breakdown, in the order shown: what is bought, then what comes back. */
const LINES: readonly { readonly line: CostLine; readonly label: string }[] = [
  { line: "solar", label: "Solar panels" },
  { line: "inverter", label: "Inverter replacements" },
  { line: "battery", label: "Battery" },
  { line: "heatPump", label: "Heat pump" },
  { line: "grant", label: "Heat pump grant" },
  { line: "charger", label: "EV charger" },
  { line: "ev", label: "Electric vehicle" },
  { line: "boiler", label: "Boilers not bought" },
  { line: "petrolCar", label: "Petrol cars not bought" },
  { line: "energy", label: "Energy savings" },
  { line: "leftOver", label: "Life left at the end" },
];

export interface LifetimeRow {
  readonly item: string;
  /** Pounds spent, zero or more. */
  readonly spent: number;
  /** Pounds saved or credited, drawn to the left of zero: zero or less. */
  readonly saved: number;
}

/** The breakdown's lines that hold any money, each split into spent (right) and saved (left). */
export function lifetimeRows(breakdown: CostBreakdown): LifetimeRow[] {
  return LINES.filter(({ line }) => Math.abs(breakdown[line]) >= 0.5).map(({ line, label }) => ({
    item: label,
    spent: Math.max(0, breakdown[line]),
    saved: Math.min(0, breakdown[line]),
  }));
}

const SPENT: Series<LifetimeRow> = { key: "spent", label: "Spent", colour: "var(--series-2)" };
const SAVED: Series<LifetimeRow> = {
  key: "saved",
  label: "Saved or credited",
  colour: "var(--series-1)",
};

const ROW_HEIGHT = 30;

interface LifetimeChartProps {
  readonly lifetime: LifetimeCosts;
  readonly periodYears: number;
}

/** Where a setup's money goes and comes from over the years compared, line by line. */
export function LifetimeChart({ lifetime, periodYears }: LifetimeChartProps) {
  const rows = lifetimeRows(lifetime.breakdown);
  const net = lifetime.netSavingPounds;
  const title = `Costs and savings over ${periodYears} years: net ${net >= 0 ? "saving" : "loss"} ${formatWholePounds(Math.abs(net))}`;
  // Savings are shown as positive amounts in the tooltip and table; the bar's side says which.
  const shown = (value: number) => formatWholePounds(Math.abs(value));
  return (
    <ChartFrame
      title={title}
      rows={rows}
      labelKey="item"
      labelHeading="Item"
      series={[SPENT, SAVED]}
      format={shown}
    >
      <ResponsiveContainer width="100%" height={rows.length * ROW_HEIGHT + 64}>
        <BarChart
          data={rows}
          layout="vertical"
          stackOffset="sign"
          margin={{ top: 8, right: 16, left: 8, bottom: 0 }}
        >
          <CartesianGrid {...GRID_PROPS} vertical horizontal={false} />
          <XAxis
            type="number"
            {...AXIS_PROPS}
            tickFormatter={(value: number) => `£${Math.abs(value / 1000)}k`}
          />
          <YAxis type="category" dataKey="item" {...AXIS_PROPS} width={160} />
          <ReferenceLine x={0} stroke="var(--chart-axis)" />
          <Tooltip {...TOOLTIP_PROPS} formatter={(value) => shown(Number(value))} />
          <Legend {...LEGEND_PROPS} />
          <Bar
            dataKey={SPENT.key}
            name={SPENT.label}
            stackId="money"
            fill={SPENT.colour}
            radius={[0, 4, 4, 0]}
            maxBarSize={18}
          />
          <Bar
            dataKey={SAVED.key}
            name={SAVED.label}
            stackId="money"
            fill={SAVED.colour}
            radius={[4, 0, 0, 4]}
            maxBarSize={18}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
