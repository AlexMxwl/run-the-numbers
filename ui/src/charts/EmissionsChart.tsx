import type { EmissionLine, EmissionsBreakdown, LifecycleCarbon } from "@rtn/domain";
import {
  Bar,
  BarStack,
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
import { formatTonnes, formatTonnesTick } from "#src/format.ts";
import { Glossed } from "#src/Glossed.tsx";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import { BASELINE_NAME, SYSTEM_NAME } from "./comparison.ts";
import { Swatch } from "./Swatch.tsx";
import {
  AXIS_PROPS,
  BASELINE_COLOUR,
  CHART_HEIGHT,
  GRID_PROPS,
  MAX_BAR_WIDTH,
  axisTitle,
} from "./chart-style.ts";

/** Each line of a year's emissions, named as the tooltip lists it. */
export const LINE_LABELS: Record<EmissionLine, string> = {
  solar: "Solar panels made",
  inverter: "Replacement inverter made",
  battery: "Battery made",
  heatPump: "Heat pump made",
  cooking: "Electric cooking appliances made",
  charger: "EV charger made",
  ev: "Electric vehicle made",
  boiler: "Gas boiler made",
  petrolCar: "Petrol vehicle made",
  electricity: "Grid electricity",
  exportCredit: "Exported electricity",
  gasAndPetrol: "Gas and petrol",
  inUse: "Energy in use",
};

export const LINES = Object.keys(LINE_LABELS) as EmissionLine[];

/** The lines for running the home and the vehicle. Every other line is a device being made. */
export const USAGE: ReadonlySet<EmissionLine> = new Set([
  "electricity",
  "exportCredit",
  "gasAndPetrol",
  "inUse",
]);

/** One line of a year, kgCO2e. */
export interface EmissionsItem {
  readonly label: string;
  readonly kg: number;
  /** From making a device, rather than from energy used. */
  readonly made: boolean;
}

export interface EmissionsRow {
  /** "Year 1" and so on. */
  readonly year: string;
  /** What this setup emits in the year, kgCO2e. */
  readonly system: number;
  /** What the baseline emits in the year. */
  readonly baseline: number;
  /** Each one's year in two parts: energy used, and devices made. */
  readonly systemUsage: number;
  readonly systemMade: number;
  readonly baselineUsage: number;
  readonly baselineMade: number;
  /** Each one's emissions so far, at the end of the year. */
  readonly systemTotal: number;
  readonly baselineTotal: number;
  /** Each one's year, line by line: energy used, then devices made, each largest first. For the tooltip. */
  readonly systemItems: readonly EmissionsItem[];
  readonly baselineItems: readonly EmissionsItem[];
}

/** A year's lines worth showing: anything under half a kilogram is left out. */
function itemised(breakdown: EmissionsBreakdown): EmissionsItem[] {
  return LINES.filter((line) => breakdown[line] >= 0.5)
    .map((line) => ({ label: LINE_LABELS[line], kg: breakdown[line], made: !USAGE.has(line) }))
    .sort((a, b) => Number(a.made) - Number(b.made) || b.kg - a.kg);
}

/** The carbon of the energy used in a breakdown, or of the devices made. */
const part = (breakdown: EmissionsBreakdown, made: boolean) =>
  LINES.filter((line) => USAGE.has(line) !== made).reduce((sum, line) => sum + breakdown[line], 0);

/** Two breakdowns added line by line. */
function plus(a: EmissionsBreakdown, b: EmissionsBreakdown): EmissionsBreakdown {
  return Object.fromEntries(LINES.map((line) => [line, a[line] + b[line]])) as EmissionsBreakdown;
}

/**
 * Each year: what the setup and the baseline emit, and their cumulative totals.
 * Day one's devices are counted in year 1, the year they are bought. Without
 * manufacturing, every figure is of energy used alone.
 */
export function emissionsRows(lifecycle: LifecycleCarbon, manufacturing = true): EmissionsRow[] {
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
    const systemUsage = part(system, false);
    const baselineUsage = part(baseline, false);
    const systemMade = manufacturing ? part(system, true) : 0;
    const baselineMade = manufacturing ? part(baseline, true) : 0;
    const own = systemUsage + systemMade;
    const theirs = baselineUsage + baselineMade;
    const shown = (item: EmissionsItem) => manufacturing || !item.made;
    systemTotal += own;
    baselineTotal += theirs;
    return {
      year: `Year ${index + 1}`,
      system: own,
      baseline: theirs,
      systemUsage,
      systemMade,
      baselineUsage,
      baselineMade,
      systemTotal,
      baselineTotal,
      systemItems: itemised(system).filter(shown),
      baselineItems: itemised(baseline).filter(shown),
    };
  });
}

/**
 * The row in which the setup's cumulative total falls to the baseline's for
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
 * Round ticks for the bars' axis and the cumulative totals' axis, with zero at
 * the same height on both and the same number of steps above and below it,
 * so the two share their grid lines. Emissions are never below zero, so
 * both axes normally start at zero; anything below would get its own steps.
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

/** A figure in tonnes, the 2 in CO₂ set small. One span, so the row keeps it together at its right. */
function Tonnes({ kg }: { readonly kg: number }) {
  return (
    <span>
      <Glossed>{`${formatTonnes(kg)} tCO2e`}</Glossed>
    </span>
  );
}

/** Two shades of a side's colour, mixed with the page so the grid does not show through: usage stronger, manufacturing paler. */
const usageShade = (colour: string) => `color-mix(in srgb, ${colour} 75%, var(--page))`;
const madeShade = (colour: string) => `color-mix(in srgb, ${colour} 35%, var(--page))`;

/** One side of the comparison: its name, its colour, and its bars from the bottom of the stack up. */
interface SideStyle {
  readonly id: "system" | "baseline";
  readonly label: string;
  readonly colour: string;
  readonly usage: Series<EmissionsRow>;
  readonly made: Series<EmissionsRow>;
  /** Both together. In the table only. */
  readonly year: Series<EmissionsRow>;
  /** All its emissions so far, drawn as a line. */
  readonly total: Series<EmissionsRow>;
}

function sideStyle(side: SideStyle["id"], label: string, colour: string): SideStyle {
  return {
    id: side,
    label,
    colour,
    usage: { key: `${side}Usage`, label: `${label}: usage`, colour: usageShade(colour) },
    made: { key: `${side}Made`, label: `${label}: manufacturing`, colour: madeShade(colour) },
    year: { key: side, label: `${label}: each year`, colour },
    total: { key: `${side}Total`, label: `${label}: cumulative total`, colour },
  };
}

const SYSTEM = sideStyle("system", SYSTEM_NAME, "var(--series-1)");
const BASELINE = sideStyle("baseline", BASELINE_NAME, BASELINE_COLOUR);

/** The legend, a line for each side: its bars from the bottom up, then its cumulative total. */
function EmissionsLegend({
  sides,
  bars,
}: {
  readonly sides: readonly SideStyle[];
  readonly bars: (side: SideStyle) => readonly Series<EmissionsRow>[];
}) {
  return (
    <div className="emissions-legend">
      {sides.map((side) => (
        <ul key={side.id}>
          {bars(side).map((series) => (
            <li key={series.key}>
              <Swatch colour={series.colour} />
              {series.label}
            </li>
          ))}
          <li>
            <svg width="16" height="10" viewBox="0 0 16 10" aria-hidden="true">
              <path d="M0 5h16" stroke={side.colour} strokeWidth="2" />
              <circle
                cx="8"
                cy="5"
                r="3"
                fill="var(--surface)"
                stroke={side.colour}
                strokeWidth="2"
              />
            </svg>
            {side.total.label}
          </li>
        </ul>
      ))}
    </div>
  );
}

function Side({
  side,
  items,
  total,
}: {
  readonly side: SideStyle;
  readonly items: readonly EmissionsItem[];
  readonly total: number;
}) {
  return (
    <div className="emissions-side" style={{ borderColor: side.colour }}>
      <dt className="emissions-side-title" style={{ color: side.colour }}>
        {side.label}
      </dt>
      {items.map((item) => (
        <dd key={item.label}>
          <span>
            <Swatch colour={(item.made ? side.made : side.usage).colour} />
            {item.label}
          </span>{" "}
          <Tonnes kg={item.kg} />
        </dd>
      ))}
      <dd className="payback-tooltip-total">
        <span>In the year</span> <Tonnes kg={total} />
      </dd>
    </div>
  );
}

/** Each side's emissions in the year hovered, line by line, and both cumulative totals. */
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
        <Side side={SYSTEM} items={row.systemItems} total={row.system} />
        <Side side={BASELINE} items={row.baselineItems} total={row.baseline} />
        <dt className="payback-tooltip-heading">Cumulative totals at the end of {when}</dt>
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

/** Whether a chart counts the carbon of making devices, as well as of the energy used. */
export function ManufacturingToggle({
  included,
  onChange,
}: {
  readonly included: boolean;
  readonly onChange: (included: boolean) => void;
}) {
  return (
    <label className="chart-toggle">
      <input
        type="checkbox"
        checked={included}
        onChange={(event) => onChange(event.target.checked)}
      />
      Include manufacturing emissions
    </label>
  );
}

interface EmissionsChartProps {
  readonly lifecycle: LifecycleCarbon;
  readonly periodYears: number;
  /** Count the carbon of making devices, as well as of the energy used. */
  readonly manufacturing: boolean;
  readonly onManufacturing: (included: boolean) => void;
}

/**
 * What the setup and the baseline each emit year by year, as bars of energy
 * used with the devices made on top, and each one's cumulative total as a line on
 * the right-hand axis. Where the setup's line drops below the baseline's, the
 * carbon of making its devices has been paid back. Manufacturing can be left
 * out, and then there is nothing to pay back.
 */
export function EmissionsChart({
  lifecycle,
  periodYears,
  manufacturing,
  onManufacturing,
}: EmissionsChartProps) {
  const rows = emissionsRows(lifecycle, manufacturing);
  const crossing = manufacturing ? crossingYear(lifecycle) : null;
  const sides = [SYSTEM, BASELINE];
  const bars = (side: SideStyle) => (manufacturing ? [side.usage, side.made] : [side.usage]);
  const [barsScale, totalsScale] = alignedScales(rows);
  const dot = (colour: string) => ({
    r: 3,
    fill: colour,
    stroke: "var(--surface)",
    strokeWidth: 2,
  });
  return (
    <ChartFrame
      title={`Cumulative emissions over ${periodYears} years`}
      rows={rows}
      labelKey="year"
      labelHeading="Year"
      series={sides.flatMap((side) => [
        ...bars(side),
        ...(manufacturing ? [side.year] : []),
        side.total,
      ])}
      controls={<ManufacturingToggle included={manufacturing} onChange={onManufacturing} />}
      format={formatTonnes}
      unit="tCO2e"
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT + 40}>
        <ComposedChart
          data={rows}
          maxBarSize={MAX_BAR_WIDTH}
          margin={{ top: 20, right: 8, left: 8, bottom: 0 }}
        >
          <CartesianGrid yAxisId="year" {...GRID_PROPS} />
          <XAxis dataKey="year" {...AXIS_PROPS} tickFormatter={(year: string) => year.slice(5)} />
          <YAxis
            yAxisId="year"
            {...AXIS_PROPS}
            domain={barsScale.domain}
            ticks={barsScale.ticks}
            tickFormatter={formatTonnesTick}
            width={64}
            label={axisTitle("Each year (tCO2e)")}
          />
          <YAxis
            yAxisId="total"
            orientation="right"
            {...AXIS_PROPS}
            domain={totalsScale.domain}
            ticks={totalsScale.ticks}
            tickFormatter={formatTonnesTick}
            width={64}
            label={axisTitle("Cumulative total (tCO2e)", "right")}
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
          <Legend content={<EmissionsLegend sides={sides} bars={bars} />} />
          {sides.map((side) => (
            // Rounded as one bar, whichever part is at the top. No stackId: it would name the clip shapes,
            // and every open setup's chart would then share one set.
            <BarStack key={side.id} radius={[3, 3, 0, 0]}>
              {bars(side).map((series) => (
                <Bar
                  key={series.key}
                  yAxisId="year"
                  dataKey={series.key}
                  name={series.label}
                  fill={series.colour}
                />
              ))}
            </BarStack>
          ))}
          {sides.map(({ id, total }) => (
            <Line
              key={id}
              yAxisId="total"
              dataKey={total.key}
              name={total.label}
              stroke={total.colour}
              strokeWidth={2}
              dot={dot(total.colour)}
              isAnimationActive={false}
            />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
