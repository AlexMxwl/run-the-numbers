import type { Accounts } from "@rtn/domain";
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
import { formatPercent, formatWhole } from "#src/format.ts";
import { Glossed } from "#src/Glossed.tsx";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import {
  AXIS_PROPS,
  CHART_HEIGHT,
  GRID_PROPS,
  LEGEND_PROPS,
  MAX_BAR_WIDTH,
  TOOLTIP_PROPS,
  axisTitle,
} from "./chart-style.ts";
import { StackTooltip } from "./StackTooltip.tsx";
import { type EnergyRow, energyByMonth } from "./monthly.ts";

/** Electricity used, by end use: one stacked bar per month. EV charging in its shade on the monthly emissions chart. */
const USE: Series<EnergyRow>[] = [
  { key: "applianceLoad", label: "Lights and appliances", colour: "var(--series-1)" },
  { key: "heating", label: "Heating", colour: "var(--series-2)" },
  { key: "hotWater", label: "Hot water", colour: "var(--series-3)" },
  { key: "ev", label: "EV charging", colour: "var(--series-1-pale)" },
];

/** Solar generated, split by where it went: a second stacked bar beside the first. Yellow is kept for solar. */
const SOLAR: Series<EnergyRow>[] = [
  { key: "solarSelfUsed", label: "Solar used at home", colour: "var(--series-4)" },
  { key: "solarExported", label: "Solar exported", colour: "var(--series-4-pale)" },
];

/** The month, with its self-sufficiency score when the home used anything. */
function selfSufficiencyLabel(month: unknown, row: EnergyRow | undefined): string {
  const share = row?.selfSufficiency;
  return share === null || share === undefined
    ? String(month)
    : `${String(month)}: ${formatPercent(share)} self-sufficient`;
}

/**
 * Each series keeps its colour whichever devices are installed; series that
 * are zero all year (no heat pump, say) are left out rather than recoloured.
 */
export function EnergyChart({ accounts }: { readonly accounts: Accounts }) {
  const rows = energyByMonth(accounts);
  const present = (series: Series<EnergyRow>) => rows.some((row) => row[series.key] !== 0);
  const use = USE.filter(present);
  const solar = SOLAR.filter(present);
  const drawn = (group: Series<EnergyRow>[], stackId: string) =>
    group.map((series, index) => (
      <Bar
        key={series.key}
        dataKey={series.key}
        name={series.label}
        stackId={stackId}
        fill={series.colour}
        stroke="var(--surface)"
        radius={index === group.length - 1 ? [4, 4, 0, 0] : 0}
      />
    ));
  return (
    <ChartFrame
      // Solar is the only generation, so without it the chart is use alone.
      title={
        <Glossed>
          {solar.length === 0
            ? "Electricity use per month"
            : "Electricity use and generation per month"}
        </Glossed>
      }
      unit="kWh"
      rows={rows}
      labelKey="month"
      labelHeading="Month"
      series={[...use, ...solar]}
      format={formatWhole}
      totals={
        solar.length === 0
          ? [{ label: "Total", keys: use.map((series) => series.key) }]
          : [
              { label: "Total use", keys: use.map((series) => series.key) },
              { label: "Total generation", keys: solar.map((series) => series.key) },
            ]
      }
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <BarChart
          data={rows}
          maxBarSize={MAX_BAR_WIDTH}
          barGap={2}
          margin={{ top: 8, right: 8, left: 8, bottom: 0 }}
        >
          <CartesianGrid {...GRID_PROPS} />
          <XAxis dataKey="month" {...AXIS_PROPS} />
          <YAxis {...AXIS_PROPS} tickFormatter={formatWhole} width={64} label={axisTitle("kWh")} />
          <Tooltip
            {...TOOLTIP_PROPS}
            content={(props) => {
              const row = props.payload?.[0]?.payload as EnergyRow | undefined;
              return (
                <StackTooltip
                  active={props.active}
                  row={row}
                  labelKey="month"
                  label={selfSufficiencyLabel(props.label, row)}
                  series={[...use, ...solar]}
                  format={(kWh) => `${formatWhole(kWh)} kWh`}
                  // Use and generation are two bars, so adding them together means nothing.
                  totalLabel={null}
                />
              );
            }}
          />
          <Legend {...LEGEND_PROPS} formatter={(name: string) => <Glossed>{name}</Glossed>} />
          {drawn(use, "use")}
          {drawn(solar, "solar")}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
