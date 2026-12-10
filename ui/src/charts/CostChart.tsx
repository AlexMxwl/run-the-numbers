import type { Accounts, WholeHomeTotals } from "@rtn/domain";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatPence, formatPounds } from "#src/format.ts";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import {
  AXIS_PROPS,
  CHART_HEIGHT,
  GRID_PROPS,
  LEGEND_PROPS,
  MAX_BAR_WIDTH,
  TOOLTIP_PROPS,
} from "./chart-style.ts";
import { type CostRow, costByMonth } from "./monthly.ts";

const importCost: Series<CostRow> = {
  key: "importCost",
  label: "Electricity import",
  colour: "var(--series-1)",
};
const standingCharge: Series<CostRow> = {
  key: "standingCharge",
  label: "Electricity standing charge",
  colour: "var(--series-4)",
};
/** Gas burned and its own standing charge, for a home that still heats with a boiler. */
// Gas and petrol in the same colours as in the carbon and baseline charts.
const gas: Series<CostRow> = { key: "gas", label: "Gas", colour: "var(--series-2)" };
const petrol: Series<CostRow> = { key: "petrol", label: "Petrol", colour: "var(--series-3)" };
const exportCredit: Series<CostRow> = {
  key: "exportCredit",
  label: "Export credit",
  colour: "var(--series-6)",
};
const netCost: Series<CostRow> = {
  key: "netCost",
  label: "Net cost",
  colour: "var(--text-primary)",
};

interface CostChartProps {
  readonly accounts: Accounts;
  /** Every fuel the home uses, so a gas boiler and a petrol car are paid for with the electricity. */
  readonly home: WholeHomeTotals | undefined;
}

/** Monthly bills for every fuel: what is paid above zero, export credit below, and the net cost as a line. */
export function CostChart({ accounts, home }: CostChartProps) {
  const rows = costByMonth(accounts, home);
  const present = (series: Series<CostRow>) => rows.some((row) => row[series.key] !== 0);
  // Gas and petrol only where the home still uses them; the electricity bill always.
  const paid = [importCost, standingCharge, gas, petrol].filter(
    (series) => series === importCost || series === standingCharge || present(series),
  );
  const credited = present(exportCredit);
  const series = [...paid, ...(credited ? [exportCredit] : []), netCost];
  const top = paid.at(-1)!.key;
  const total = home?.totalCostPence ?? accounts.annual.netCostPence;
  return (
    <ChartFrame
      title={`Cost: ${formatPence(total)} a year, net`}
      unit="£"
      rows={rows}
      labelKey="month"
      labelHeading="Month"
      series={series}
      format={formatPounds}
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <ComposedChart
          maxBarSize={MAX_BAR_WIDTH}
          data={rows}
          stackOffset="sign"
          margin={{ top: 8, right: 8, left: 8, bottom: 0 }}
        >
          <CartesianGrid {...GRID_PROPS} />
          <XAxis dataKey="month" {...AXIS_PROPS} />
          <YAxis {...AXIS_PROPS} tickFormatter={(value: number) => `£${value}`} width={56} />
          <Tooltip {...TOOLTIP_PROPS} formatter={(value) => formatPounds(Number(value))} />
          <Legend {...LEGEND_PROPS} />
          {paid.map((bar) => (
            <Bar
              key={bar.key}
              dataKey={bar.key}
              name={bar.label}
              stackId="cost"
              fill={bar.colour}
              stroke="var(--surface)"
              radius={bar.key === top ? [4, 4, 0, 0] : undefined}
            />
          ))}
          {credited && (
            <Bar
              dataKey={exportCredit.key}
              name={exportCredit.label}
              stackId="cost"
              fill={exportCredit.colour}
              stroke="var(--surface)"
              radius={[0, 0, 4, 4]}
            />
          )}
          <Line
            dataKey={netCost.key}
            name={netCost.label}
            stroke={netCost.colour}
            strokeWidth={2}
            dot={{ r: 4, fill: netCost.colour, stroke: "var(--surface)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
