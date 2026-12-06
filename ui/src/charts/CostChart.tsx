import type { Accounts } from "@rtn/domain";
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
  label: "Import cost",
  colour: "var(--series-1)",
};
const standingCharge: Series<CostRow> = {
  key: "standingCharge",
  label: "Standing charge",
  colour: "var(--series-2)",
};
const exportCredit: Series<CostRow> = {
  key: "exportCredit",
  label: "Export credit",
  colour: "var(--series-3)",
};
const netCost: Series<CostRow> = {
  key: "netCost",
  label: "Net cost",
  colour: "var(--text-primary)",
};
const SERIES = [importCost, standingCharge, exportCredit, netCost];

/** Monthly bills: what is paid above zero, export credit below, and the net cost as a line. */
export function CostChart({ accounts }: { readonly accounts: Accounts }) {
  const rows = costByMonth(accounts);
  return (
    <ChartFrame
      title={`Cost: ${formatPence(accounts.annual.netCostPence)} a year, net`}
      unit="£"
      rows={rows}
      labelKey="month"
      labelHeading="Month"
      series={SERIES}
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
          <Bar
            dataKey={importCost.key}
            name={importCost.label}
            stackId="cost"
            fill={importCost.colour}
            stroke="var(--surface)"
          />
          <Bar
            dataKey={standingCharge.key}
            name={standingCharge.label}
            stackId="cost"
            fill={standingCharge.colour}
            stroke="var(--surface)"
            radius={[4, 4, 0, 0]}
          />
          <Bar
            dataKey={exportCredit.key}
            name={exportCredit.label}
            stackId="cost"
            fill={exportCredit.colour}
            stroke="var(--surface)"
            radius={[0, 0, 4, 4]}
          />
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
