import type { Accounts, WholeHomeTotals } from "@rtn/domain";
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
import { formatWhole } from "#src/format.ts";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import { StackTooltip } from "./StackTooltip.tsx";
import {
  AXIS_PROPS,
  CHART_HEIGHT,
  GRID_PROPS,
  LEGEND_PROPS,
  MAX_BAR_WIDTH,
  TOOLTIP_PROPS,
  axisTitle,
} from "./chart-style.ts";
import { type CarbonRow, carbonByMonth } from "./monthly.ts";

/** Transport in the colour EV charging has in the electricity chart. */
const PARTS: readonly Series<CarbonRow>[] = [
  { key: "home", label: "Home", colour: "var(--series-1)" },
  { key: "transport", label: "Transport", colour: "var(--series-4)" },
];

interface CarbonChartProps {
  readonly accounts: Accounts;
  /** Every fuel the home uses, so gas heating and a petrol vehicle are counted with the grid. */
  readonly home: WholeHomeTotals | undefined;
}

/** Monthly emissions from every fuel, stacked: the home's, then driving's, whether on petrol or electricity. */
export function CarbonChart({ accounts, home }: CarbonChartProps) {
  const rows = carbonByMonth(accounts, home);
  const parts = PARTS.filter((part) => rows.some((row) => row[part.key] !== 0));
  const top = parts.at(-1)?.key;
  return (
    <ChartFrame
      title="Carbon emissions per month"
      unit="kgCO2e"
      rows={rows}
      labelKey="month"
      labelHeading="Month"
      series={parts}
      format={formatWhole}
      totals={[{ label: "Total", keys: parts.map((part) => part.key) }]}
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <BarChart
          data={rows}
          maxBarSize={MAX_BAR_WIDTH}
          margin={{ top: 8, right: 8, left: 8, bottom: 0 }}
        >
          <CartesianGrid {...GRID_PROPS} />
          <XAxis dataKey="month" {...AXIS_PROPS} />
          <YAxis
            {...AXIS_PROPS}
            tickFormatter={formatWhole}
            width={64}
            label={axisTitle("kgCO2e")}
          />
          <Tooltip
            {...TOOLTIP_PROPS}
            content={(props) => (
              <StackTooltip
                active={props.active}
                row={props.payload?.[0]?.payload as CarbonRow | undefined}
                labelKey="month"
                series={parts}
                format={(kg) => `${formatWhole(kg)} kgCO₂e`}
              />
            )}
          />
          {parts.length > 1 && <Legend {...LEGEND_PROPS} />}
          {parts.map((part) => (
            <Bar
              key={part.key}
              dataKey={part.key}
              name={part.label}
              stackId="carbon"
              fill={part.colour}
              stroke="var(--surface)"
              radius={part.key === top ? [4, 4, 0, 0] : undefined}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
