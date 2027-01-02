import {
  Bar,
  BarChart,
  ComposedChart,
  Line,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatDecimal, formatTonnes, formatWholePounds } from "#src/format.ts";
import type { SizeCurve, SizePoint } from "#src/ranking/sizing.ts";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import {
  AXIS_PROPS,
  CHART_HEIGHT,
  GRID_PROPS,
  LEGEND_PROPS,
  MAX_BAR_WIDTH,
  TOOLTIP_PROPS,
} from "./chart-style.ts";

export interface SizeRow {
  /** "None", or the size such as "7.5 kWh". */
  readonly size: string;
  readonly netSaving: number;
  /** The year's saving against today's home, pounds: before the battery's price. */
  readonly yearlySaving: number;
  /** Years, or null when it does not pay back within the period. */
  readonly payback: number | null;
  /**
   * Against the comparison point (no battery, or the smallest size): the
   * change in carbon from running the home over the years compared, kgCO2e.
   * Below zero is saved.
   */
  readonly inUse: number;
  /** The same, from making the devices, replacements included: the battery's share, kgCO2e. */
  readonly making: number;
  /** The two together: below zero, this size emits less over its lifetime. */
  readonly net: number;
}

/** "None", "2.5 kWh", "5 kWh". */
export const sizeLabel = (kWh: number): string =>
  kWh === 0 ? "None" : `${Number(kWh.toFixed(2))} kWh`;

/**
 * The same devices without a battery first, when that was run, then each
 * size tried. Carbon is measured from the first of them: every size shares
 * the rest of the setup's carbon, so only the change shows what the battery does.
 */
export function sizeRows(curve: SizeCurve): SizeRow[] {
  const points: SizePoint[] = [
    ...(curve.withoutBattery === null ? [] : [curve.withoutBattery]),
    ...curve.points,
  ];
  const first = points[0]!;
  const inUse = (entry: SizePoint) => entry.lifetimeKg - entry.embodiedKg;
  return points.map((entry) => ({
    size: sizeLabel(entry.kWh),
    netSaving: entry.netSavingPounds,
    yearlySaving: entry.row.savingPence / 100,
    payback: entry.paybackYears,
    inUse: inUse(entry) - inUse(first),
    making: entry.embodiedKg - first.embodiedKg,
    net: entry.lifetimeKg - first.lifetimeKg,
  }));
}

const NET_SAVING: Series<SizeRow> = {
  key: "netSaving",
  label: "Net saving",
  colour: "var(--series-1)",
};
const YEARLY_SAVING: Series<SizeRow> = {
  key: "yearlySaving",
  label: "Saving per year",
  colour: "var(--series-1)",
};
const PAYBACK: Series<SizeRow> = { key: "payback", label: "Payback", colour: "var(--series-1)" };
const IN_USE: Series<SizeRow> = {
  key: "inUse",
  label: "In use",
  colour: "var(--series-1)",
};
const NET: Series<SizeRow> = { key: "net", label: "Net change", colour: "var(--text-primary)" };
const MAKING: Series<SizeRow> = {
  key: "making",
  label: "Making the battery",
  colour: "var(--series-5)",
};

/** "£1.2k", "−£35k": short enough for the axis. */
function poundsTick(pounds: number): string {
  const thousands = Math.abs(pounds) / 1000;
  const text = `£${thousands >= 10 || Number.isInteger(thousands) ? Math.round(thousands) : thousands.toFixed(1)}k`;
  return pounds < 0 ? `−${text}` : text;
}

/** Ticks at a round step in kg, from below the lowest value to above the highest, about five of them. */
export function niceTicks(values: readonly number[]): number[] {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step =
    [10, 20, 25, 50, 100, 200, 250, 500, 1_000, 2_000, 2_500, 5_000, 10_000, 20_000, 50_000].find(
      (candidate) => (high - low) / candidate <= 5,
    ) ?? 100_000;
  const ticks: number[] = [];
  for (let tick = Math.floor(low / step) * step; tick < high + step; tick += step) {
    ticks.push(tick);
    if (tick >= high) break;
  }
  return ticks;
}

/** A dashed line at the size picked, named above the plot. */
function marker(size: string, label: string) {
  return (
    <ReferenceLine
      x={size}
      stroke="var(--text-secondary)"
      strokeDasharray="4 4"
      label={{ value: label, position: "top", fill: "var(--text-secondary)", fontSize: 12 }}
    />
  );
}

const MARGIN = { top: 24, right: 8, left: 8, bottom: 0 };

interface CostProps extends SizeNoteProps {
  readonly periodYears: number;
}

/**
 * Net saving, the year's saving and payback at each battery size tried: the
 * best value is the highest net saving. The year's saving is its own chart
 * rather than a second axis on the net saving's, so no bar is read against
 * the wrong scale; the two share their sizes, one above the other.
 */
export function BatterySizeCostCharts({
  curve,
  periodYears,
  searchYears,
  weatherYears,
}: CostProps) {
  const rows = sizeRows(curve);
  const best = sizeLabel(curve.bestForCost.kWh);
  const savingTicks = niceTicks([...rows.map((row) => row.yearlySaving), 0]);
  const paybackText = (years: number | null | undefined) =>
    years === null || years === undefined
      ? `Over ${periodYears} years`
      : `${formatDecimal(years)} years`;
  return (
    <>
      <ChartFrame
        title={`Net saving over ${periodYears} years by battery size`}
        rows={rows}
        labelKey="size"
        labelHeading="Battery"
        series={[NET_SAVING]}
        format={formatWholePounds}
      >
        <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
          <BarChart data={rows} maxBarSize={MAX_BAR_WIDTH} margin={MARGIN}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="size" {...AXIS_PROPS} />
            <YAxis {...AXIS_PROPS} tickFormatter={poundsTick} width={56} />
            <ReferenceLine y={0} stroke="var(--chart-axis)" />
            <Tooltip {...TOOLTIP_PROPS} formatter={(value) => formatWholePounds(Number(value))} />
            {marker(best, "Best value")}
            <Bar
              dataKey={NET_SAVING.key}
              name={NET_SAVING.label}
              fill={NET_SAVING.colour}
              radius={4}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartFrame>
      <ChartFrame
        title="Saving per year by battery size"
        rows={rows}
        labelKey="size"
        labelHeading="Battery"
        series={[YEARLY_SAVING]}
        format={formatWholePounds}
      >
        <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
          <BarChart data={rows} maxBarSize={MAX_BAR_WIDTH} margin={MARGIN}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="size" {...AXIS_PROPS} />
            <YAxis
              {...AXIS_PROPS}
              ticks={savingTicks}
              domain={[savingTicks[0]!, savingTicks.at(-1)!]}
              tickFormatter={(pounds: number) => formatWholePounds(pounds)}
              width={56}
            />
            <ReferenceLine y={0} stroke="var(--chart-axis)" />
            <Tooltip {...TOOLTIP_PROPS} formatter={(value) => formatWholePounds(Number(value))} />
            {marker(best, "Best value")}
            <Bar
              dataKey={YEARLY_SAVING.key}
              name={YEARLY_SAVING.label}
              fill={YEARLY_SAVING.colour}
              radius={4}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartFrame>
      <ChartFrame
        title="Payback by battery size"
        rows={rows}
        labelKey="size"
        labelHeading="Battery"
        series={[PAYBACK]}
        format={(years) => paybackText(years)}
      >
        <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
          <BarChart data={rows} maxBarSize={MAX_BAR_WIDTH} margin={MARGIN}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="size" {...AXIS_PROPS} />
            <YAxis
              {...AXIS_PROPS}
              domain={[0, periodYears]}
              tickFormatter={(years: number) => `${years} y`}
              width={48}
            />
            <Tooltip
              {...TOOLTIP_PROPS}
              formatter={(value) => paybackText(value === null ? null : Number(value))}
            />
            {marker(best, "Best value")}
            <Bar
              dataKey={PAYBACK.key}
              name={PAYBACK.label}
              fill={PAYBACK.colour}
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartFrame>
      <SizeNote curve={curve} searchYears={searchYears} weatherYears={weatherYears} />
    </>
  );
}

interface CarbonProps extends SizeNoteProps {
  readonly periodYears: number;
}

/**
 * Lifetime carbon at each battery size tried, against no battery: how it
 * changes the carbon of running the home, usually a saving below zero but
 * more where the battery charges from the grid to export at peak prices, and
 * what making it adds, above. The line nets the two; its lowest point is the
 * lowest-carbon size.
 */
export function BatterySizeCarbonChart({
  curve,
  periodYears,
  searchYears,
  weatherYears,
}: CarbonProps) {
  const rows = sizeRows(curve);
  const ticks = niceTicks(rows.flatMap((row) => [row.inUse, row.making, row.net, 0]));
  const against = curve.withoutBattery === null ? `a ${rows[0]!.size} battery` : "no battery";
  return (
    <>
      <ChartFrame
        title={`Lifetime carbon over ${periodYears} years by battery size, against ${against}`}
        unit="tCO2e"
        rows={rows}
        labelKey="size"
        labelHeading="Battery"
        series={[IN_USE, MAKING, NET]}
        format={formatTonnes}
      >
        <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
          <ComposedChart data={rows} stackOffset="sign" maxBarSize={MAX_BAR_WIDTH} margin={MARGIN}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="size" {...AXIS_PROPS} />
            <YAxis
              {...AXIS_PROPS}
              domain={[ticks[0]!, ticks.at(-1)!]}
              ticks={ticks}
              tickFormatter={(kg: number) => `${formatTonnes(kg)} t`}
              width={56}
            />
            <ReferenceLine y={0} stroke="var(--chart-axis)" />
            <Tooltip
              {...TOOLTIP_PROPS}
              formatter={(value) => `${formatTonnes(Number(value))} tCO₂e`}
            />
            <Legend {...LEGEND_PROPS} />
            {marker(sizeLabel(curve.bestForCarbon.kWh), "Lowest carbon")}
            <Bar
              dataKey={IN_USE.key}
              name={IN_USE.label}
              stackId="carbon"
              fill={IN_USE.colour}
              radius={[0, 0, 4, 4]}
              isAnimationActive={false}
            />
            <Bar
              dataKey={MAKING.key}
              name={MAKING.label}
              stackId="carbon"
              fill={MAKING.colour}
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            />
            <Line
              dataKey={NET.key}
              name={NET.label}
              stroke={NET.colour}
              strokeWidth={2}
              dot={{ r: 4, fill: NET.colour, stroke: "var(--surface)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartFrame>
      <SizeNote curve={curve} searchYears={searchYears} weatherYears={weatherYears} />
    </>
  );
}

/** Which sizes won, whether no battery beats them, and whether a larger one went untried. */
interface SizeNoteProps {
  readonly curve: SizeCurve;
  /** Years of weather the sizes were compared in, from the first. */
  readonly searchYears: number;
  /** Years of weather the ranking ran: the table's rows, the best sizes among them, ran in each. */
  readonly weatherYears: number;
}

function SizeNote({ curve, searchYears, weatherYears }: SizeNoteProps) {
  const largest = curve.points.at(-1)!.kWh;
  const none = curve.withoutBattery;
  const noneBetter = [
    none !== null && none.netSavingPounds > curve.bestForCost.netSavingPounds ? "saves more" : null,
    none !== null && none.lifetimeKg < curve.bestForCarbon.lifetimeKg ? "emits less" : null,
  ].filter((part) => part !== null);
  return (
    <p className="note">
      Best value at {sizeLabel(curve.bestForCost.kWh)}, lowest carbon at{" "}
      {sizeLabel(curve.bestForCarbon.kWh)}.
      {noneBetter.length > 0 && ` The same setup without a battery ${noneBetter.join(" and ")}.`}
      {curve.mayBeLarger
        ? " The costs have changed since this run, and a best size is now the largest tried: press Run to try larger ones."
        : curve.stoppedEarly
          ? ` Sizes above ${sizeLabel(largest)} were not run: two sizes in a row had already done worse on both.`
          : ""}
      {searchYears < weatherYears &&
        ` Sizes are compared in the first ${searchYears === 1 ? "year" : `${searchYears} years`} of weather; the table shows the best sizes over all ${weatherYears}.`}
    </p>
  );
}
