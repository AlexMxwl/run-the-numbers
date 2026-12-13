import type { BaselineComparison, WholeHomeTotals } from "@rtn/domain";
import type { ReactNode } from "react";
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
import { formatWholePounds, formatWhole } from "#src/format.ts";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import { snugTicks } from "./axis.ts";
import {
  AXIS_PROPS,
  GRID_PROPS,
  LEGEND_PROPS,
  PAIRED_CHART_HEIGHT,
  TOOLTIP_PROPS,
} from "./chart-style.ts";
import {
  BASELINE_NAME,
  type FuelRow,
  aloneBySetup,
  carbonBySetup,
  costBySetup,
} from "./comparison.ts";
import type { SpreadRow } from "./spread.ts";

const FUELS: Series<FuelRow>[] = [
  { key: "electricity", label: "Electricity", colour: "var(--series-1)" },
  { key: "gas", label: "Gas", colour: "var(--series-2)" },
  { key: "petrol", label: "Petrol", colour: "var(--series-3)" },
];

const BAR_WIDTH = 72;

interface SetupChartProps {
  readonly title: string;
  readonly unit?: string;
  readonly rows: FuelRow[];
  /** For the tooltip, with its unit. */
  readonly format: (value: number) => string;
  /** For the table, whose headings carry the unit. */
  readonly tableFormat?: (value: number) => string;
  readonly tick: (value: number) => string;
  /** Each setup's best and worst year, by setup name, drawn as a line through its bar. */
  readonly ranges?: readonly SpreadRow[];
}

/** A bar's row with its range, when it has one. */
type RangedRow = FuelRow & { readonly range?: SpreadRow };

interface RangeShapeProps {
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
}

/** A thin line with a cap at each end, from the best year to the worst. */
function RangeShape({ x = 0, y = 0, width = 0, height = 0 }: RangeShapeProps) {
  if (height === 0 && width === 0) return null;
  const top = Math.min(y, y + height);
  const bottom = Math.max(y, y + height);
  const centre = x + width / 2;
  const cap = Math.min(width * 0.25, 14);
  return (
    <g stroke="var(--text-primary)" strokeWidth={2} strokeLinecap="round">
      <line x1={centre} x2={centre} y1={top} y2={bottom} />
      <line x1={centre - cap} x2={centre + cap} y1={top} y2={top} />
      <line x1={centre - cap} x2={centre + cap} y1={bottom} y2={bottom} />
    </g>
  );
}

/** A bar's fuels, their total and, over several years of weather, its range. */
function SetupTooltip({
  active,
  row,
  fuels,
  format,
}: {
  readonly active: boolean | undefined;
  readonly row: RangedRow | undefined;
  readonly fuels: readonly Series<FuelRow>[];
  readonly format: (value: number) => string;
}) {
  if (!active || row === undefined) return null;
  const total = fuels.reduce((sum, fuel) => sum + (row[fuel.key] as number), 0);
  return (
    <div className="spread-tooltip" style={TOOLTIP_PROPS.contentStyle}>
      <p className="spread-tooltip-label">{row.setup}</p>
      <dl>
        {fuels.map((fuel) => (
          <div key={fuel.key}>
            <dt style={{ color: fuel.colour }}>{fuel.label}</dt>
            <dd>{format(row[fuel.key] as number)}</dd>
          </div>
        ))}
        <div className="tooltip-total">
          <dt>Total</dt>
          <dd>{format(total)}</dd>
        </div>
        {row.range !== undefined && (
          <div>
            <dt>Range over {row.range.years} years</dt>
            <dd>
              {format(row.range.min)} to {format(row.range.max)}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

/** One stacked bar per setup, split by fuel. Electricity can be below zero when export earns more than imports cost. */
function SetupChart({
  title,
  unit,
  rows,
  format,
  tableFormat = format,
  tick,
  ranges,
}: SetupChartProps) {
  const fuels = FUELS.filter((fuel) => rows.some((row) => row[fuel.key] !== 0));
  const data: RangedRow[] = rows.map((row) => {
    const range = ranges?.find((entry) => entry.label === row.setup);
    return range === undefined ? row : { ...row, range };
  });
  const ranged = data.some((row) => row.range !== undefined);
  // Fitted to the stacks and the range lines, rounded up in small steps so the bars fill the chart.
  const ticks = snugTicks(
    Math.min(
      0,
      ...data.map((row) =>
        Math.min(
          fuels.reduce((sum, fuel) => sum + Math.min(0, row[fuel.key] as number), 0),
          row.range?.min ?? 0,
        ),
      ),
    ),
    Math.max(
      0,
      ...data.map((row) =>
        Math.max(
          fuels.reduce((sum, fuel) => sum + Math.max(0, row[fuel.key] as number), 0),
          row.range?.max ?? 0,
        ),
      ),
    ),
  );
  return (
    <ChartFrame
      title={title}
      unit={unit}
      rows={rows}
      labelKey="setup"
      labelHeading="Setup"
      series={fuels}
      format={tableFormat}
    >
      <ResponsiveContainer width="100%" height={PAIRED_CHART_HEIGHT}>
        <BarChart
          data={data}
          stackOffset="sign"
          maxBarSize={BAR_WIDTH}
          margin={{ top: 8, right: 8, left: 8, bottom: 0 }}
        >
          <CartesianGrid {...GRID_PROPS} />
          <XAxis dataKey="setup" {...AXIS_PROPS} />
          <YAxis
            {...AXIS_PROPS}
            domain={[ticks[0]!, ticks[ticks.length - 1]!]}
            ticks={ticks}
            tickFormatter={tick}
            width={64}
          />
          {/* Laid over the bars on an axis of its own, so the range is not given a slot beside them. */}
          {ranged && <XAxis xAxisId="range" dataKey="setup" hide />}
          <Tooltip
            {...TOOLTIP_PROPS}
            content={(props) => (
              <SetupTooltip
                active={props.active}
                row={(props.payload?.[0]?.payload as RangedRow | undefined) ?? undefined}
                fuels={fuels}
                format={format}
              />
            )}
          />
          <Legend {...LEGEND_PROPS} />
          {fuels.map((fuel) => (
            <Bar
              key={fuel.key}
              dataKey={fuel.key}
              name={fuel.label}
              stackId="fuel"
              fill={fuel.colour}
              stroke="var(--surface)"
            />
          ))}
          {ranged && (
            <Bar
              xAxisId="range"
              dataKey={(row: RangedRow) =>
                row.range === undefined ? undefined : [row.range.min, row.range.max]
              }
              name={`Range over ${ranges?.[0]?.years ?? 0} years`}
              legendType="none"
              isAnimationActive={false}
              shape={(props: RangeShapeProps) => <RangeShape {...props} />}
            />
          )}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/**
 * A year's whole-home cost or carbon, against the baseline: heating with gas
 * and driving on petrol. For the baseline itself, its own bar alone.
 */
export function ComparisonChart({
  comparison,
  alone,
  measure,
  ranges,
  beside,
  below,
}: {
  readonly comparison?: BaselineComparison;
  /** Without a comparison: the baseline's own totals, drawn as a single bar. */
  readonly alone?: WholeHomeTotals;
  readonly measure: "cost" | "carbon";
  /** Each setup's best and worst year, when more than one year of weather was run. */
  readonly ranges?: readonly SpreadRow[];
  /** A chart to its right on a wide screen, and under it on a phone. */
  readonly beside?: ReactNode;
  /** Said under both charts. */
  readonly below?: ReactNode;
}) {
  const rows = (measure: "costPence" | "carbonKg"): FuelRow[] =>
    comparison !== undefined
      ? measure === "costPence"
        ? costBySetup(comparison)
        : carbonBySetup(comparison)
      : alone !== undefined
        ? aloneBySetup(BASELINE_NAME, alone, measure)
        : [];
  return (
    <div className="comparison">
      <div className="comparison-charts">
        {measure === "cost" ? (
          <SetupChart
            title="Net energy expenditure per year"
            rows={rows("costPence")}
            format={formatWholePounds}
            tick={(value) => `£${formatWhole(value)}`}
            ranges={ranges}
          />
        ) : (
          <SetupChart
            title="Carbon emissions per year"
            unit="kgCO2e"
            rows={rows("carbonKg")}
            format={(value) => `${formatWhole(value)} kgCO₂e`}
            tableFormat={formatWhole}
            tick={formatWhole}
            ranges={ranges}
          />
        )}
        {beside}
      </div>
      {below}
    </div>
  );
}
