import type { Accounts } from "@rtn/domain";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatWhole } from "#src/format.ts";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import {
  AXIS_PROPS,
  CHART_HEIGHT,
  GRID_PROPS,
  MAX_BAR_WIDTH,
  TOOLTIP_PROPS,
} from "./chart-style.ts";
import { type CarbonRow, carbonByMonth } from "./monthly.ts";
import { Subscripted } from "#src/Subscripted.tsx";

const CARBON: Series<CarbonRow> = { key: "carbon", label: "Emissions", colour: "var(--series-1)" };

/** Emissions from electricity imported from the grid. One series, so the heading names it and there is no legend. */
export function CarbonChart({ accounts }: { readonly accounts: Accounts }) {
  const rows = carbonByMonth(accounts);
  return (
    <ChartFrame
      title={
        <Subscripted
          text={`Carbon: ${formatWhole(accounts.annual.carbonKg)} kgCO2e a Year from Grid Imports`}
        />
      }
      unit="kgCO2e"
      rows={rows}
      labelKey="month"
      labelHeading="Month"
      series={[CARBON]}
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
          <Bar
            dataKey={CARBON.key}
            name={CARBON.label}
            fill={CARBON.colour}
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
