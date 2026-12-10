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
import {
  AXIS_PROPS,
  CHART_HEIGHT,
  GRID_PROPS,
  LEGEND_PROPS,
  MAX_BAR_WIDTH,
  TOOLTIP_PROPS,
} from "./chart-style.ts";
import { type CarbonRow, carbonByMonth } from "./monthly.ts";
import { Subscripted } from "#src/Subscripted.tsx";

/** The same fuels, in the same colours, as the comparison with the baseline. */
const FUELS: readonly Series<CarbonRow>[] = [
  { key: "electricity", label: "Electricity", colour: "var(--series-1)" },
  { key: "gas", label: "Gas", colour: "var(--series-2)" },
  { key: "petrol", label: "Petrol", colour: "var(--series-3)" },
];

interface CarbonChartProps {
  readonly accounts: Accounts;
  /** Every fuel the home uses, so gas heating and a petrol car are counted with the grid. */
  readonly home: WholeHomeTotals | undefined;
}

/** Monthly emissions, stacked by fuel: the grid's, and any gas and petrol the home still burns. */
export function CarbonChart({ accounts, home }: CarbonChartProps) {
  const rows = carbonByMonth(accounts, home);
  const fuels = FUELS.filter((fuel) => rows.some((row) => row[fuel.key] !== 0));
  const total = home?.totalCarbonKg ?? accounts.annual.carbonKg;
  const top = fuels.at(-1)?.key;
  return (
    <ChartFrame
      title={
        <Subscripted
          text={
            home === undefined
              ? `Carbon: ${formatWhole(total)} kgCO2e a year from grid imports`
              : `Carbon: ${formatWhole(total)} kgCO2e a year`
          }
        />
      }
      unit="kgCO2e"
      rows={rows}
      labelKey="month"
      labelHeading="Month"
      series={fuels}
      format={formatWhole}
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <BarChart
          data={rows}
          maxBarSize={MAX_BAR_WIDTH}
          margin={{ top: 8, right: 8, left: 8, bottom: 0 }}
        >
          <CartesianGrid {...GRID_PROPS} />
          <XAxis dataKey="month" {...AXIS_PROPS} />
          <YAxis {...AXIS_PROPS} tickFormatter={formatWhole} width={56} />
          <Tooltip
            {...TOOLTIP_PROPS}
            formatter={(value) => `${formatWhole(Number(value))} kgCO₂e`}
          />
          {fuels.length > 1 && <Legend {...LEGEND_PROPS} />}
          {fuels.map((fuel) => (
            <Bar
              key={fuel.key}
              dataKey={fuel.key}
              name={fuel.label}
              stackId="carbon"
              fill={fuel.colour}
              stroke="var(--surface)"
              radius={fuel.key === top ? [4, 4, 0, 0] : undefined}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
