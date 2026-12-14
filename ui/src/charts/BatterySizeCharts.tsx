import {
  Bar,
  BarChart,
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
  /** Years, or null when it does not pay back within the period. */
  readonly payback: number | null;
  /** Carbon over the years compared from running the home, kgCO2e. */
  readonly inUse: number;
  /** Carbon over the years compared from making the devices, replacements included, kgCO2e. */
  readonly making: number;
}

export const sizeLabel = (kWh: number): string =>
  kWh === 0 ? "None" : `${formatDecimal(kWh)} kWh`;

/** The same devices without a battery first, when that was run, then each size tried. */
export function sizeRows(curve: SizeCurve): SizeRow[] {
  const points: SizePoint[] = [
    ...(curve.withoutBattery === null ? [] : [curve.withoutBattery]),
    ...curve.points,
  ];
  return points.map((entry) => ({
    size: sizeLabel(entry.kWh),
    netSaving: entry.netSavingPounds,
    payback: entry.paybackYears,
    inUse: entry.lifetimeKg - entry.embodiedKg,
    making: entry.embodiedKg,
  }));
}

const NET_SAVING: Series<SizeRow> = {
  key: "netSaving",
  label: "Net saving",
  colour: "var(--series-1)",
};
const PAYBACK: Series<SizeRow> = { key: "payback", label: "Payback", colour: "var(--series-1)" };
const IN_USE: Series<SizeRow> = {
  key: "inUse",
  label: "In use",
  colour: "var(--series-1)",
};
const MAKING: Series<SizeRow> = {
  key: "making",
  label: "Making the devices",
  colour: "var(--series-5)",
};

/** "£1.2k", "−£35k": short enough for the axis. */
function poundsTick(pounds: number): string {
  const thousands = Math.abs(pounds) / 1000;
  const text = `£${thousands >= 10 || Number.isInteger(thousands) ? Math.round(thousands) : thousands.toFixed(1)}k`;
  return pounds < 0 ? `−${text}` : text;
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

interface CostProps {
  readonly curve: SizeCurve;
  readonly periodYears: number;
}

/** Net saving and payback at each battery size tried: the best value is the highest net saving. */
export function BatterySizeCostCharts({ curve, periodYears }: CostProps) {
  const rows = sizeRows(curve);
  const best = sizeLabel(curve.bestForCost.kWh);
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
      <SizeNote curve={curve} />
    </>
  );
}

interface CarbonProps {
  readonly curve: SizeCurve;
  readonly periodYears: number;
}

/**
 * Carbon over the years compared at each battery size tried: in use, and from
 * making the devices. Only the battery's share of the making changes with size.
 */
export function BatterySizeCarbonChart({ curve, periodYears }: CarbonProps) {
  const rows = sizeRows(curve);
  return (
    <>
      <ChartFrame
        title={`Lifetime carbon over ${periodYears} years by battery size`}
        unit="tCO2e"
        rows={rows}
        labelKey="size"
        labelHeading="Battery"
        series={[IN_USE, MAKING]}
        format={formatTonnes}
        totals={[{ label: "Total", keys: ["inUse", "making"] }]}
      >
        <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
          <BarChart data={rows} maxBarSize={MAX_BAR_WIDTH} margin={MARGIN}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="size" {...AXIS_PROPS} />
            <YAxis
              {...AXIS_PROPS}
              tickFormatter={(kg: number) => `${formatTonnes(kg)} t`}
              width={48}
            />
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
              stroke="var(--surface)"
              isAnimationActive={false}
            />
            <Bar
              dataKey={MAKING.key}
              name={MAKING.label}
              stackId="carbon"
              fill={MAKING.colour}
              stroke="var(--surface)"
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartFrame>
      <SizeNote curve={curve} />
    </>
  );
}

/** Which sizes won, and whether a larger one went untried. */
function SizeNote({ curve }: { readonly curve: SizeCurve }) {
  const largest = curve.points.at(-1)!.kWh;
  return (
    <p className="note">
      Best value at {sizeLabel(curve.bestForCost.kWh)}, lowest carbon at{" "}
      {sizeLabel(curve.bestForCarbon.kWh)}.
      {curve.mayBeLarger
        ? " The costs have changed since this run, and a best size is now the largest tried: press Run to try larger ones."
        : curve.stoppedEarly
          ? ` Sizes above ${sizeLabel(largest)} were not run: two sizes in a row had already done worse on both.`
          : ""}
    </p>
  );
}
