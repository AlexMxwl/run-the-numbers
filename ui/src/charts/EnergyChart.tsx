import type { Accounts } from "@rtn/domain";
import { type ReactNode, useId } from "react";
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
  PAIRED_CHART_HEIGHT,
  TOOLTIP_PROPS,
  axisTitle,
} from "./chart-style.ts";
import { Swatch } from "./Swatch.tsx";
import { snugTicks } from "./axis.ts";
import { type EnergyRow, energyByMonth, energyByYear } from "./monthly.ts";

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

/**
 * Where it came from: a second stacked bar beside the first, striped so it
 * reads as supply, not use. Yellow is kept for solar.
 */
const SUPPLY: Series<EnergyRow>[] = [
  { key: "solarUsed", label: "Solar used at home", colour: "var(--series-4-pale)", hatched: true },
  { key: "gridImport", label: "Grid import", colour: "var(--series-7)", hatched: true },
];

/** What was sold, below zero under the supply, from the axis down. */
const EXPORTS: Series<EnergyRow>[] = [
  { key: "solarExported", label: "Solar exported", colour: "var(--series-4)", hatched: true },
  { key: "batteryExported", label: "Battery exported", colour: "var(--series-6)", hatched: true },
];

/** Figures are in whole kWh, so anything less all year is nothing to show. */
const LEAST_SHOWN_KWH = 0.5;

const kWh = (value: number) => `${formatWhole(value)} kWh`;

/**
 * The bar under the pointer: what the electricity was used for, with the
 * total, or where it came from, exports below zero, to the net import.
 */
function EnergyTooltip({
  row,
  label,
  side,
  series,
}: {
  readonly row: EnergyRow;
  readonly label: string;
  readonly side: "use" | "supply";
  readonly series: readonly Series<EnergyRow>[];
}) {
  const value = (each: Series<EnergyRow>) => row[each.key] as number;
  const used = usedOf(row);
  // What came in and did not go back out to the grid, less what was used: the battery's and
  // inverter's losses, and any change in what the battery holds. Not drawn: it is small. Shown
  // under the total supply, so that the supply bar is seen to be taller than the use bar by it.
  const supplied = suppliedOf(row);
  const losses = supplied - used;
  const exported = new Set(EXPORTS.map((each) => each.key));
  const inward = series.filter((each) => !exported.has(each.key));
  const outward = series.filter((each) => exported.has(each.key));
  // Exports are drawn below zero, but read as amounts sent out.
  const line = (each: Series<EnergyRow>) => (
    <div key={each.key}>
      <dt>
        <Swatch colour={each.colour} hatched={each.hatched} />
        <Glossed>{each.label}</Glossed>
      </dt>
      <dd>{kWh(exported.has(each.key) ? Math.abs(value(each)) : value(each))}</dd>
    </div>
  );
  return (
    <div className="spread-tooltip" style={TOOLTIP_PROPS.contentStyle}>
      <p className="spread-tooltip-label">
        {side === "use" ? "Electricity use" : "Electricity supply"}: {label}
      </p>
      <dl>
        {/* Top down, as the bar is stacked. */}
        {[...(side === "use" ? series : inward)].reverse().map(line)}
        <div className="tooltip-total">
          <dt>{side === "use" ? "Total use" : "Total supply"}</dt>
          <dd>{kWh(side === "use" ? used : supplied)}</dd>
        </div>
        {side === "supply" && Math.abs(losses) >= LEAST_SHOWN_KWH && (
          <div>
            <dt>
              <Swatch colour="transparent" />
              Energy losses{supplied > 0 && ` (${formatPercent(losses / supplied)})`}
            </dt>
            <dd>{kWh(losses)}</dd>
          </div>
        )}
        {side === "supply" && outward.map(line)}
      </dl>
    </div>
  );
}

const usedOf = (row: EnergyRow) => USE.reduce((sum, each) => sum + (row[each.key] as number), 0);
const suppliedOf = (row: EnergyRow) => row.solarUsed + row.gridImport + row.batteryExported;

/**
 * Why the supply bars stand taller than the use bars: what is lost storing
 * electricity in the battery and converting it, each month and over the year.
 * A month's figure also takes in any change in what the battery holds, which
 * evens out over the year. Nothing when there is nothing lost.
 */
function LossesNote({
  rows,
  year,
}: {
  readonly rows: readonly EnergyRow[];
  readonly year: EnergyRow;
}) {
  const yearly = suppliedOf(year) - usedOf(year);
  if (yearly < LEAST_SHOWN_KWH) return null;
  const monthly = rows.map((row) => suppliedOf(row) - usedOf(row));
  return (
    <p className="range-note">
      Supply is a little more than use because of energy lost storing electricity in the battery and
      converting it: {formatWhole(Math.min(...monthly))} to {kWh(Math.max(...monthly))} a month, and{" "}
      {kWh(yearly)} over the year.
    </p>
  );
}

/** Stripes in the page's colour over each hatched series' own, for its bars and legend. */
function Hatches({
  series,
  prefix,
}: {
  readonly series: readonly Series<EnergyRow>[];
  readonly prefix: string;
}) {
  return (
    <defs>
      {series
        .filter((each) => each.hatched)
        .map((each) => (
          <pattern
            key={each.key}
            id={`${prefix}-${each.key}`}
            width={6}
            height={6}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width={6} height={6} style={{ fill: each.colour }} />
            <rect width={2} height={6} style={{ fill: "var(--surface)", opacity: 0.3 }} />
          </pattern>
        ))}
    </defs>
  );
}

/** The series drawn for these rows: those that are nothing throughout are left out rather than recoloured. */
function seriesFor(rows: readonly EnergyRow[]) {
  const present = (series: Series<EnergyRow>) =>
    rows.some((row) => Math.abs(row[series.key] as number) >= LEAST_SHOWN_KWH);
  const use = USE.filter(present);
  const supply = [...SUPPLY.filter(present), ...EXPORTS.filter(present)];
  return { use, supply, all: [...use, ...supply] };
}

/** The use bar, then the supply bar beside it, with exports below zero. */
function energyBars(rows: readonly EnergyRow[], prefix: string, label: (row: EnergyRow) => string) {
  const { use, supply } = seriesFor(rows);
  const fill = (series: Series<EnergyRow>) =>
    series.hatched ? `url(#${prefix}-${series.key})` : series.colour;
  const above = supply.filter((series) => !series.key.endsWith("Exported"));
  const below = supply.filter((series) => series.key.endsWith("Exported"));
  const drawn = (group: Series<EnergyRow>[], stackId: string) =>
    group.map((series, index) => (
      <Bar
        key={series.key}
        dataKey={series.key}
        name={series.label}
        stackId={stackId}
        fill={fill(series)}
        stroke="var(--surface)"
        // The far end is rounded. A bar below zero is drawn from the axis down, so that is its first two corners too.
        radius={index === group.length - 1 ? [4, 4, 0, 0] : 0}
      />
    ));
  return [
    <Hatches key="hatches" series={supply} prefix={prefix} />,
    <Tooltip
      key="tooltip"
      {...TOOLTIP_PROPS}
      // One bar at a time: use and supply measure different things, so each has its own note.
      shared={false}
      content={(props) => {
        const hovered = props.payload?.[0];
        const row = hovered?.payload as EnergyRow | undefined;
        if (!props.active || row === undefined) return null;
        const side = use.some((series) => series.key === hovered?.dataKey) ? "use" : "supply";
        return (
          <EnergyTooltip
            row={row}
            label={label(row)}
            side={side}
            series={side === "use" ? use : supply}
          />
        );
      }}
    />,
    <Legend
      key="legend"
      {...LEGEND_PROPS}
      formatter={(name: string) => <Glossed>{name}</Glossed>}
    />,
    ...drawn(use, "use"),
    ...drawn(above, "supply"),
    ...drawn(below, "supply"),
  ];
}

/** The chart's title: solar is the only generation, so without it there are only imports. */
const titleFor = (rows: readonly EnergyRow[], period: string) =>
  seriesFor(rows).supply.some((series) => series.key === "solarUsed")
    ? `Electricity use and supply per ${period}`
    : `Electricity use and imports per ${period}`;

const tableTotals = (rows: readonly EnergyRow[]) => {
  const { use, supply } = seriesFor(rows);
  const netImport = ["gridImport", "solarExported", "batteryExported"];
  return [
    { label: "Total use", keys: use.map((series) => series.key) },
    {
      label: "Net import",
      keys: supply.map((series) => series.key).filter((key) => netImport.includes(key)),
    },
  ];
};

/**
 * Each series keeps its colour whichever devices are installed; series that
 * are nothing all year (no heat pump, say) are left out rather than recoloured.
 */
export function EnergyChart({ accounts }: { readonly accounts: Accounts }) {
  const rows = energyByMonth(accounts);
  const prefix = useId().replaceAll(":", "");
  return (
    <>
      <ChartFrame
        title={titleFor(rows, "month")}
        unit="kWh"
        rows={rows}
        labelKey="month"
        labelHeading="Month"
        series={seriesFor(rows).all}
        format={formatWhole}
        totals={tableTotals(rows)}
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
            <YAxis
              {...AXIS_PROPS}
              tickFormatter={formatWhole}
              width={64}
              label={axisTitle("kWh")}
            />
            {energyBars(rows, prefix, (row) => row.month)}
          </BarChart>
        </ResponsiveContainer>
      </ChartFrame>
      <LossesNote rows={rows} year={energyByYear(accounts)} />
    </>
  );
}

/** The widest annual bars, as wide as the yearly cost and carbon bars. */
const ANNUAL_BAR_WIDTH = 72;

/**
 * The year's use and supply as the months show them, one pair of bars, with
 * the box plots of how they vary with the weather beside it when there are any.
 */
export function AnnualEnergyChart({
  accounts,
  beside,
  below,
}: {
  readonly accounts: Accounts;
  /** Given how many spaces this chart's gridlines leave, so its own can line up with them. */
  readonly beside?: (intervals: number) => ReactNode;
  readonly below?: ReactNode;
}) {
  const row = energyByYear(accounts);
  const rows = [row];
  const prefix = useId().replaceAll(":", "");
  const { use, supply } = seriesFor(rows);
  const stack = (group: readonly Series<EnergyRow>[], sign: 1 | -1) =>
    group.reduce((sum, series) => sum + Math.max(0, sign * (row[series.key] as number)), 0);
  const ticks = snugTicks(-stack(supply, -1), Math.max(stack(use, 1), stack(supply, 1)));
  return (
    <div className="comparison">
      <div className="comparison-charts">
        <ChartFrame
          title={titleFor(rows, "year")}
          unit="kWh"
          rows={rows}
          labelKey="month"
          labelHeading="Period"
          series={seriesFor(rows).all}
          format={formatWhole}
          totals={tableTotals(rows)}
        >
          <ResponsiveContainer width="100%" height={PAIRED_CHART_HEIGHT}>
            <BarChart
              data={rows}
              maxBarSize={ANNUAL_BAR_WIDTH}
              barGap={6}
              stackOffset="sign"
              margin={{ top: 8, right: 8, left: 8, bottom: 0 }}
            >
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="month" {...AXIS_PROPS} />
              <YAxis
                {...AXIS_PROPS}
                domain={[ticks[0]!, ticks[ticks.length - 1]!]}
                ticks={[...ticks]}
                tickFormatter={formatWhole}
                width={64}
                label={axisTitle("kWh")}
              />
              {energyBars(rows, prefix, () => "year")}
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
        {beside?.(ticks.length - 1)}
      </div>
      {below}
    </div>
  );
}
