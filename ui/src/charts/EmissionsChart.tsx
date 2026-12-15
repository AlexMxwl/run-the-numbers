import type { EmissionLine, EmissionsBreakdown, LifecycleCarbon } from "@rtn/domain";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatTonnes } from "#src/format.ts";
import { Subscripted } from "#src/Subscripted.tsx";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import { BASELINE_NAME, SYSTEM_NAME } from "./comparison.ts";
import {
  AXIS_PROPS,
  CHART_HEIGHT,
  GRID_PROPS,
  LEGEND_PROPS,
  MAX_BAR_WIDTH,
} from "./chart-style.ts";

/** Each line of a year's emissions, named as the tooltip lists it. */
const LINE_LABELS: Record<EmissionLine, string> = {
  solar: "Solar panels made",
  inverter: "Replacement inverter made",
  battery: "Battery made",
  heatPump: "Heat pump made",
  charger: "EV charger made",
  ev: "Electric vehicle made",
  boiler: "Gas boiler made",
  petrolCar: "Petrol car made",
  electricity: "Grid electricity",
  gasAndPetrol: "Gas and petrol",
  inUse: "Energy in use",
  leftOver: "Life left in devices, credited",
};

const LINES = Object.keys(LINE_LABELS) as EmissionLine[];

/** One line of a year: kgCO2e, negative for a credit. */
export interface EmissionsItem {
  readonly label: string;
  readonly kg: number;
}

export interface EmissionsRow {
  /** "Year 1" and so on. */
  readonly year: string;
  /** What this setup emits in the year, kgCO2e. */
  readonly system: number;
  /** What the baseline emits in the year. */
  readonly baseline: number;
  /** Each one's emissions so far, at the end of the year. */
  readonly systemTotal: number;
  readonly baselineTotal: number;
  /** Each one's year, line by line: emissions largest first, then any credit. For the tooltip. */
  readonly systemItems: readonly EmissionsItem[];
  readonly baselineItems: readonly EmissionsItem[];
}

/** A year's lines worth showing: anything under half a kilogram either way is left out. */
function itemised(breakdown: EmissionsBreakdown): EmissionsItem[] {
  return LINES.filter((line) => Math.abs(breakdown[line]) >= 0.5)
    .map((line) => ({ label: LINE_LABELS[line], kg: breakdown[line] }))
    .sort((a, b) => b.kg - a.kg);
}

const sum = (breakdown: EmissionsBreakdown) =>
  LINES.reduce((total, line) => total + breakdown[line], 0);

/** Two breakdowns added line by line. */
function plus(a: EmissionsBreakdown, b: EmissionsBreakdown): EmissionsBreakdown {
  return Object.fromEntries(LINES.map((line) => [line, a[line] + b[line]])) as EmissionsBreakdown;
}

/**
 * Each year: what the setup and the baseline emit, and their running totals.
 * Day one's devices are counted in year 1, the year they are bought.
 */
export function emissionsRows(lifecycle: LifecycleCarbon): EmissionsRow[] {
  const [dayOne, ...years] = lifecycle.yearlyEmissions;
  if (dayOne === undefined) return [];
  const yearly =
    years.length === 0
      ? [dayOne]
      : years.map((year, index) =>
          index === 0
            ? {
                system: plus(dayOne.system, year.system),
                baseline: plus(dayOne.baseline, year.baseline),
              }
            : year,
        );
  let systemTotal = 0;
  let baselineTotal = 0;
  return yearly.map(({ system, baseline }, index) => {
    const own = sum(system);
    const theirs = sum(baseline);
    systemTotal += own;
    baselineTotal += theirs;
    return {
      year: `Year ${index + 1}`,
      system: own,
      baseline: theirs,
      systemTotal,
      baselineTotal,
      systemItems: itemised(system),
      baselineItems: itemised(baseline),
    };
  });
}

/**
 * The row in which the setup's running total falls to the baseline's for
 * good, from the carbon payback. Null when it never does, or when the setup
 * is never above the baseline, so there is no crossing to mark.
 */
export function crossingYear(lifecycle: LifecycleCarbon): string | null {
  const years = lifecycle.paybackYears;
  if (years === null || years === 0) return null;
  return `Year ${Math.max(1, Math.ceil(years))}`;
}

/** The smallest round step, 1, 2, 2.5 or 5 times a power of ten, at least this big. */
function niceStep(least: number): number {
  const power = 10 ** Math.floor(Math.log10(least));
  return [1, 2, 2.5, 5, 10].map((multiple) => multiple * power).find((step) => step >= least)!;
}

/** An axis's range and its ticks, in kgCO2e. */
export interface AxisScale {
  readonly domain: [number, number];
  readonly ticks: number[];
}

/** Steps above zero on both axes. */
const STEPS_ABOVE = 4;

/**
 * Round ticks for the bars' axis and the running totals' axis, with zero at
 * the same height on both and the same number of steps above and below it,
 * so the two share their grid lines. The life left in devices, credited in
 * the last year, can take a bar below zero.
 */
export function alignedScales(
  rows: readonly EmissionsRow[],
): readonly [bars: AxisScale, totals: AxisScale] {
  const bars = rows.flatMap((row) => [row.system, row.baseline]);
  const totals = rows.flatMap((row) => [row.systemTotal, row.baselineTotal]);
  const barsStep = niceStep(Math.max(1, ...bars) / STEPS_ABOVE);
  const totalsStep = niceStep(Math.max(1, ...totals) / STEPS_ABOVE);
  const stepsBelow = Math.max(
    Math.ceil(-Math.min(0, ...bars) / barsStep),
    Math.ceil(-Math.min(0, ...totals) / totalsStep),
  );
  const scale = (step: number): AxisScale => ({
    domain: [-stepsBelow * step, STEPS_ABOVE * step],
    ticks: Array.from({ length: stepsBelow + STEPS_ABOVE + 1 }, (_, i) => (i - stepsBelow) * step),
  });
  return [scale(barsStep), scale(totalsStep)];
}

/** "12t", "−3.5t": tonnes, short enough for the axis. */
function tonnesTick(kg: number): string {
  const tonnes = kg / 1000;
  const text = `${Math.abs(tonnes) >= 10 || tonnes === Math.round(tonnes) ? Math.round(Math.abs(tonnes)) : Math.abs(tonnes).toFixed(1)}t`;
  return kg < 0 ? `−${text}` : text;
}

/** A figure in tonnes, the 2 in CO₂ set small. One span, so the row keeps it together at its right. */
function Tonnes({ kg }: { readonly kg: number }) {
  return (
    <span>
      <Subscripted text={`${formatTonnes(kg)} tCO2e`} />
    </span>
  );
}

const SYSTEM: Series<EmissionsRow> = {
  key: "system",
  label: SYSTEM_NAME,
  colour: "var(--series-1)",
};
const BASELINE: Series<EmissionsRow> = {
  key: "baseline",
  label: BASELINE_NAME,
  colour: "var(--series-2)",
};
const SYSTEM_TOTAL: Series<EmissionsRow> = {
  key: "systemTotal",
  label: `${SYSTEM_NAME}, running total`,
  colour: "var(--series-1)",
};
const BASELINE_TOTAL: Series<EmissionsRow> = {
  key: "baselineTotal",
  label: `${BASELINE_NAME}, running total`,
  colour: "var(--series-2)",
};

/** A small square in a series' colour, as in the legend. */
function Swatch({ colour }: { readonly colour: string }) {
  return <span className="emissions-swatch" style={{ background: colour }} aria-hidden="true" />;
}

function Side({
  title,
  colour,
  items,
  total,
}: {
  readonly title: string;
  readonly colour: string;
  readonly items: readonly EmissionsItem[];
  readonly total: number;
}) {
  return (
    <div className="emissions-side" style={{ borderColor: colour }}>
      <dt className="emissions-side-title" style={{ color: colour }}>
        <Swatch colour={colour} />
        {title}
      </dt>
      {items.map((item) => (
        <dd key={item.label}>
          <span>{item.label}</span> <Tonnes kg={item.kg} />
        </dd>
      ))}
      <dd className="payback-tooltip-total">
        <span>In the year</span> <Tonnes kg={total} />
      </dd>
    </div>
  );
}

/** Each side's emissions in the year hovered, line by line, and both running totals. */
function EmissionsTooltip({
  active,
  payload,
}: {
  readonly active?: boolean;
  readonly payload?: readonly { readonly payload?: EmissionsRow }[];
}) {
  const row = payload?.[0]?.payload;
  if (!active || row === undefined) return null;
  const when = row.year.toLowerCase();
  return (
    <div className="payback-tooltip">
      <p className="payback-tooltip-title">{row.year}</p>
      <dl>
        <Side
          title={SYSTEM.label}
          colour={SYSTEM.colour}
          items={row.systemItems}
          total={row.system}
        />
        <Side
          title={BASELINE.label}
          colour={BASELINE.colour}
          items={row.baselineItems}
          total={row.baseline}
        />
        <dt className="payback-tooltip-heading">Running totals at the end of {when}</dt>
        <dd>
          <span style={{ color: SYSTEM.colour }}>
            <Swatch colour={SYSTEM.colour} />
            {SYSTEM.label}
          </span>{" "}
          <Tonnes kg={row.systemTotal} />
        </dd>
        <dd>
          <span style={{ color: BASELINE.colour }}>
            <Swatch colour={BASELINE.colour} />
            {BASELINE.label}
          </span>{" "}
          <Tonnes kg={row.baselineTotal} />
        </dd>
      </dl>
    </div>
  );
}

interface EmissionsChartProps {
  readonly lifecycle: LifecycleCarbon;
  readonly periodYears: number;
}

/**
 * What the setup and the baseline each emit year by year, as bars, with each
 * one's running total as a line on the right-hand axis. Where the setup's
 * line drops below the baseline's, the carbon of making its devices has been
 * paid back.
 */
export function EmissionsChart({ lifecycle, periodYears }: EmissionsChartProps) {
  const rows = emissionsRows(lifecycle);
  const crossing = crossingYear(lifecycle);
  const [barsScale, totalsScale] = alignedScales(rows);
  const dot = (colour: string) => ({
    r: 3,
    fill: colour,
    stroke: "var(--surface)",
    strokeWidth: 2,
  });
  return (
    <ChartFrame
      title={<Subscripted text={`Cumulative emissions over ${periodYears} years (tCO2e)`} />}
      rows={rows}
      labelKey="year"
      labelHeading="Year"
      series={[SYSTEM, BASELINE, SYSTEM_TOTAL, BASELINE_TOTAL]}
      format={formatTonnes}
      unit="tCO2e"
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT + 40}>
        <ComposedChart
          data={rows}
          maxBarSize={MAX_BAR_WIDTH}
          margin={{ top: 20, right: 8, left: 8, bottom: 0 }}
        >
          <CartesianGrid {...GRID_PROPS} />
          <XAxis dataKey="year" {...AXIS_PROPS} tickFormatter={(year: string) => year.slice(5)} />
          <YAxis
            yAxisId="year"
            {...AXIS_PROPS}
            domain={barsScale.domain}
            ticks={barsScale.ticks}
            tickFormatter={tonnesTick}
            width={64}
            label={{
              value: "Each year",
              angle: -90,
              position: "insideLeft",
              style: { textAnchor: "middle", fill: "var(--text-secondary)", fontSize: 12 },
            }}
          />
          <YAxis
            yAxisId="total"
            orientation="right"
            {...AXIS_PROPS}
            domain={totalsScale.domain}
            ticks={totalsScale.ticks}
            tickFormatter={tonnesTick}
            width={64}
            label={{
              value: "Running total",
              angle: 90,
              position: "insideRight",
              style: { textAnchor: "middle", fill: "var(--text-secondary)", fontSize: 12 },
            }}
          />
          <ReferenceLine yAxisId="year" y={0} stroke="var(--chart-axis)" />
          {crossing !== null && (
            <ReferenceLine
              yAxisId="total"
              x={crossing}
              stroke="var(--text-secondary)"
              strokeDasharray="4 3"
              label={{
                value: "Carbon payback",
                position: "insideTopLeft",
                fill: "var(--text-secondary)",
                fontSize: 12,
              }}
            />
          )}
          <Tooltip content={<EmissionsTooltip />} cursor={{ fill: "var(--chart-hover)" }} />
          <Legend {...LEGEND_PROPS} />
          <Bar
            yAxisId="year"
            dataKey={SYSTEM.key}
            name={`${SYSTEM.label}, each year`}
            fill={SYSTEM.colour}
            fillOpacity={0.6}
            radius={[3, 3, 0, 0]}
          />
          <Bar
            yAxisId="year"
            dataKey={BASELINE.key}
            name={`${BASELINE.label}, each year`}
            fill={BASELINE.colour}
            fillOpacity={0.6}
            radius={[3, 3, 0, 0]}
          />
          <Line
            yAxisId="total"
            dataKey={SYSTEM_TOTAL.key}
            name={SYSTEM_TOTAL.label}
            stroke={SYSTEM_TOTAL.colour}
            strokeWidth={2}
            dot={dot(SYSTEM_TOTAL.colour)}
            isAnimationActive={false}
          />
          <Line
            yAxisId="total"
            dataKey={BASELINE_TOTAL.key}
            name={BASELINE_TOTAL.label}
            stroke={BASELINE_TOTAL.colour}
            strokeWidth={2}
            dot={dot(BASELINE_TOTAL.colour)}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
