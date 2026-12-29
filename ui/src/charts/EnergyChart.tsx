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

/**
 * Electricity used, by end use: one stacked bar per month. In the shades of
 * the monthly emissions chart, where heating includes hot water, so hot water
 * has a teal of its own here, clear of all three blues.
 */
const USE: Series<EnergyRow>[] = [
  { key: "applianceLoad", label: "Lights and appliances", colour: "var(--series-1)" },
  { key: "heating", label: "Heating", colour: "var(--series-1-deep)" },
  { key: "hotWater", label: "Hot water", colour: "var(--series-1-teal)" },
  { key: "ev", label: "EV charging", colour: "var(--series-1-pale)" },
];

/** Where it came from: a second stacked bar beside the first. Yellow is kept for solar. */
const SUPPLY: Series<EnergyRow>[] = [
  { key: "solarUsed", label: "Solar used at home", colour: "var(--series-4)" },
  { key: "gridImport", label: "Grid import", colour: "var(--series-7)" },
];

/** What was sold, below zero under the supply, from the axis down. */
const EXPORTS: Series<EnergyRow>[] = [
  { key: "solarExported", label: "Solar exported", colour: "var(--series-4-pale)" },
  { key: "batteryExported", label: "Battery exported", colour: "var(--series-6)" },
];

/** Figures are in whole kWh, so anything less all year is nothing to show. */
const LEAST_SHOWN_KWH = 0.5;

/** The month, with its self-sufficiency score when the home used anything. */
function selfSufficiencyLabel(month: unknown, row: EnergyRow | undefined): string {
  const share = row?.selfSufficiency;
  return share === null || share === undefined
    ? String(month)
    : `${String(month)}: ${formatPercent(share)} self-sufficient`;
}

/**
 * Each series keeps its colour whichever devices are installed; series that
 * are nothing all year (no heat pump, say) are left out rather than recoloured.
 */
export function EnergyChart({ accounts }: { readonly accounts: Accounts }) {
  const rows = energyByMonth(accounts);
  const present = (series: Series<EnergyRow>) =>
    rows.some((row) => Math.abs(row[series.key] as number) >= LEAST_SHOWN_KWH);
  const use = USE.filter(present);
  const supply = SUPPLY.filter(present);
  const exported = EXPORTS.filter(present);
  const all = [...use, ...supply, ...exported];
  const drawn = (group: Series<EnergyRow>[], stackId: string) =>
    group.map((series, index) => (
      <Bar
        key={series.key}
        dataKey={series.key}
        name={series.label}
        stackId={stackId}
        fill={series.colour}
        stroke="var(--surface)"
        // The far end is rounded. A bar below zero is drawn from the axis down, so that is its first two corners too.
        radius={index === group.length - 1 ? [4, 4, 0, 0] : 0}
      />
    ));
  return (
    <ChartFrame
      // Solar is the only generation, so without it there are only imports.
      title={
        supply.some((series) => series.key === "solarUsed")
          ? "Electricity use and generation per month"
          : "Electricity use and imports per month"
      }
      unit="kWh"
      rows={rows}
      labelKey="month"
      labelHeading="Month"
      series={all}
      format={formatWhole}
      totals={[
        { label: "Total use", keys: use.map((series) => series.key) },
        { label: "Total solar used and import", keys: supply.map((series) => series.key) },
      ]}
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <BarChart
          data={rows}
          maxBarSize={MAX_BAR_WIDTH}
          barGap={2}
          stackOffset="sign"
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
                  series={all}
                  format={(kWh) => `${formatWhole(kWh)} kWh`}
                  // Use and supply are two bars, so adding them together means nothing.
                  totalLabel={null}
                />
              );
            }}
          />
          <Legend {...LEGEND_PROPS} formatter={(name: string) => <Glossed>{name}</Glossed>} />
          {drawn(use, "use")}
          {drawn(supply, "supply")}
          {drawn(exported, "supply")}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
