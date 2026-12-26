import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Glossed } from "#src/Glossed.tsx";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import {
  AXIS_PROPS,
  GRID_PROPS,
  PAIRED_CHART_HEIGHT,
  TOOLTIP_PROPS,
  axisTitle,
} from "./chart-style.ts";
import type { Spread, SpreadRow } from "./spread.ts";

/** The table's columns: each year's figure, lowest to highest, then the average the other charts show. */
const STATS: Series<SpreadRow>[] = [
  { key: "min", label: "Lowest", colour: "var(--text-secondary)" },
  { key: "lowerQuartile", label: "Lower quartile", colour: "var(--text-secondary)" },
  { key: "median", label: "Median", colour: "var(--text-secondary)" },
  { key: "upperQuartile", label: "Upper quartile", colour: "var(--text-secondary)" },
  { key: "max", label: "Highest", colour: "var(--text-secondary)" },
  { key: "mean", label: "Average", colour: "var(--text-secondary)" },
];

/**
 * Room left under the axis where the yearly chart beside it has its legend,
 * so the two plots are the same height and their axes line up.
 */
const LEGEND_ROOM = 22;
/** The box is this share of its column's width, up to a limit; the whisker caps half of it. */
const BOX_SHARE = 0.55;
const MAX_BOX_WIDTH = 72;

/** Steps an axis may move in, as multiples of a power of ten. */
const STEP_MULTIPLES = [1, 1.5, 2, 2.5, 3, 5];
/** Spaces between gridlines when there is no chart alongside to match. */
const DEFAULT_INTERVALS = 4;

/** Round steps from smallest to largest, in whole numbers so no two ticks read the same. */
function* roundSteps(): Generator<number> {
  for (let power = 1; ; power *= 10) {
    for (const multiple of STEP_MULTIPLES) {
      if (Number.isInteger(multiple * power)) yield multiple * power;
    }
  }
}

/** One box's axis: the values at its bottom and top, and round ticks between. */
export interface SpreadAxis {
  readonly domain: readonly [number, number];
  readonly ticks: readonly number[];
}

/**
 * An axis for each box. The axes do not start at zero: what matters here is
 * how far apart the years are, and from zero a spread of a few percent would
 * be too thin to see. Every axis covers the same width, so a box twice as
 * tall as another varies twice as much. Each runs from its first tick to its
 * last in the given number of steps, so given as many as the yearly chart
 * beside it, the gridlines of all of them line up. The boxes themselves then
 * sit wherever their values fall, as near the middle as round ticks allow.
 */
export function spreadAxes(
  rows: readonly SpreadRow[],
  intervals: number = DEFAULT_INTERVALS,
): SpreadAxis[] {
  const widest = Math.max(...rows.map((row) => row.max - row.min));
  const largest = Math.max(...rows.map((row) => Math.abs(row.max)));
  // Clear of the ends. A single year, or years all alike, still get an axis either side of the value.
  const pad = widest > 0 ? widest * 0.05 : Math.max(largest * 0.05, 1);
  for (const step of roundSteps()) {
    const bottoms = rows.map((row) => bottomTick(row, step, intervals, pad));
    if (bottoms.some((bottom) => bottom === undefined)) continue;
    return bottoms.map((bottom) => {
      const ticks = Array.from({ length: intervals + 1 }, (_, index) => bottom! + index * step);
      return { domain: [ticks[0]!, ticks[intervals]!], ticks };
    });
  }
  return [];
}

/** The multiple of the step to start a box's axis at, to centre it best; undefined if the axis is too short for it. */
function bottomTick(
  row: SpreadRow,
  step: number,
  intervals: number,
  pad: number,
): number | undefined {
  // An amount never below zero does not need an axis that is.
  const low = row.min >= 0 ? Math.max(0, row.min - pad) : row.min - pad;
  const first = Math.ceil((row.max + pad) / step) - intervals;
  const last = Math.floor(low / step);
  if (first > last) return undefined;
  const centred = Math.round((row.min + row.max) / 2 / step - intervals / 2);
  const lowest = row.min >= 0 ? Math.max(0, first) : first;
  return Math.min(last, Math.max(lowest, centred)) * step;
}

interface BoxShapeProps {
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  readonly payload?: SpreadRow;
  readonly colour: string;
}

/**
 * One upright box and its whiskers. The bar it replaces runs from the lowest
 * year at the bottom to the highest at the top, so every other number is
 * placed along it in proportion.
 */
function BoxShape({ x = 0, y = 0, width = 0, height = 0, payload, colour }: BoxShapeProps) {
  if (payload === undefined) return null;
  // However the bar's height is signed, the lowest year is at the bottom.
  const top = Math.min(y, y + height);
  const bottom = Math.max(y, y + height);
  const range = payload.max - payload.min;
  const at = (value: number) =>
    range > 0 ? bottom - ((value - payload.min) / range) * (bottom - top) : bottom;
  const centre = x + width / 2;
  const boxWidth = Math.min(width * BOX_SHARE, MAX_BOX_WIDTH);
  const capWidth = boxWidth / 2;
  const upper = at(payload.upperQuartile);
  const lower = at(payload.lowerQuartile);
  return (
    <g>
      {/* Whiskers: from the lowest year to the highest, with a cap at each end. */}
      <line x1={centre} x2={centre} y1={top} y2={bottom} stroke={colour} strokeWidth={2} />
      {[top, bottom].map((end, index) => (
        <line
          key={index}
          x1={centre - capWidth / 2}
          x2={centre + capWidth / 2}
          y1={end}
          y2={end}
          stroke={colour}
          strokeWidth={2}
        />
      ))}
      {/* The box: the middle half of the years. */}
      <rect
        x={centre - boxWidth / 2}
        y={upper}
        width={boxWidth}
        height={Math.max(lower - upper, 2)}
        rx={4}
        fill={colour}
        fillOpacity={0.25}
        stroke={colour}
        strokeWidth={2}
      />
      {/* The median, across the box. */}
      <line
        x1={centre - boxWidth / 2}
        x2={centre + boxWidth / 2}
        y1={at(payload.median)}
        y2={at(payload.median)}
        stroke={colour}
        strokeWidth={3}
      />
      {/* The average: the figure the table and the other charts show. */}
      <circle
        cx={centre}
        cy={at(payload.mean)}
        r={4.5}
        fill="var(--surface)"
        stroke="var(--text-primary)"
        strokeWidth={2}
      />
    </g>
  );
}

interface SpreadTooltipProps {
  readonly active?: boolean;
  readonly payload?: readonly { readonly payload?: SpreadRow }[];
  readonly format: (value: number) => string;
}

const stat = (key: keyof Spread) => STATS.find((entry) => entry.key === key)!;

/**
 * The tooltip's figures top to bottom as the box stands: highest first,
 * lowest last, with the median and the average in the order of their values.
 */
export function tooltipOrder(row: Spread): Series<SpreadRow>[] {
  const middle =
    row.mean > row.median ? [stat("mean"), stat("median")] : [stat("median"), stat("mean")];
  return [stat("max"), stat("upperQuartile"), ...middle, stat("lowerQuartile"), stat("min")];
}

function SpreadTooltip({ active, payload, format }: SpreadTooltipProps) {
  const row = payload?.[0]?.payload;
  if (!active || row === undefined) return null;
  return (
    <div className="spread-tooltip" style={TOOLTIP_PROPS.contentStyle}>
      <p className="spread-tooltip-label">
        {row.label} over {row.years} years
      </p>
      <dl>
        {tooltipOrder(row).map((entry) => (
          // The average is the figure the table and the yearly chart show, so it stands out.
          <div key={entry.key} className={entry.key === "mean" ? "tooltip-total" : undefined}>
            <dt>{entry.label}</dt>
            <dd>{format(row[entry.key] as number)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

interface SpreadPlotProps {
  readonly row: SpreadRow;
  /** This box's axis: see spreadAxes. */
  readonly axis: SpreadAxis;
  readonly title: string;
  /** On the axis. Left out for £, which each tick shows. */
  readonly unit: string | undefined;
  readonly colour: string;
  readonly format: (value: number) => string;
  readonly tick: (value: number) => string;
}

/**
 * One upright box on an axis of its own. A setup's spread can be a few
 * percent of its total, and on an axis shared with a baseline twice the size
 * it would shrink to a line; every axis has the same scale, so heights still compare.
 */
function SpreadPlot({ row, axis, title, unit, colour, format, tick }: SpreadPlotProps) {
  return (
    <div className="spread-plot">
      <ResponsiveContainer width="100%" height={PAIRED_CHART_HEIGHT}>
        <BarChart
          data={[row]}
          barCategoryGap={0}
          margin={{ top: 8, right: 4, left: 4, bottom: LEGEND_ROOM }}
        >
          <CartesianGrid {...GRID_PROPS} />
          <XAxis type="category" dataKey="label" {...AXIS_PROPS} interval={0} />
          <YAxis
            type="number"
            {...AXIS_PROPS}
            domain={[axis.domain[0], axis.domain[1]]}
            ticks={axis.ticks as number[]}
            tickFormatter={tick}
            allowDataOverflow
            width={unit === undefined ? 56 : 64}
            label={unit === undefined ? undefined : axisTitle(unit)}
          />
          <Tooltip
            {...TOOLTIP_PROPS}
            content={(props) => (
              <SpreadTooltip
                active={props.active}
                payload={props.payload as SpreadTooltipProps["payload"]}
                format={format}
              />
            )}
          />
          <Bar
            dataKey={(entry: SpreadRow) => [entry.min, entry.max]}
            name={title}
            isAnimationActive={false}
            shape={(props: Omit<BoxShapeProps, "colour">) => (
              <BoxShape {...props} colour={colour} />
            )}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

interface SpreadChartProps {
  readonly title: string;
  /** On each axis and the table's headings. Leave out when the figures show it, as £ does. */
  readonly unit?: string;
  readonly rows: readonly SpreadRow[];
  /** A colour for each box, by its label. */
  readonly colours: Readonly<Record<string, string>>;
  /** For the tooltip, with its unit. */
  readonly format: (value: number) => string;
  /** For the table, whose headings carry the unit. */
  readonly tableFormat?: (value: number) => string;
  readonly tick: (value: number) => string;
  /** Spaces between the gridlines of the chart beside it, for these to line up with. */
  readonly intervals?: number;
}

/**
 * Box and whisker plots of a yearly figure over every year of weather run:
 * whiskers to the lowest and highest year, a box round the middle half, a
 * line at the median and a dot at the average. Each box has its own axis, on
 * one scale, so heights compare but levels are read off the axes or the table.
 */
export function SpreadChart({
  title,
  unit,
  rows,
  colours,
  format,
  tableFormat = format,
  tick,
  intervals,
}: SpreadChartProps) {
  const axes = spreadAxes(rows, intervals);
  return (
    <ChartFrame
      title={<Glossed>{title}</Glossed>}
      unit={unit}
      rows={rows}
      labelKey="label"
      labelHeading="Year to year"
      series={STATS}
      format={tableFormat}
    >
      <div className="spread-plots">
        {rows.map((row, index) => (
          <SpreadPlot
            key={row.label}
            row={row}
            axis={axes[index]!}
            title={title}
            unit={unit}
            colour={colours[row.label] ?? "var(--series-1)"}
            format={format}
            tick={tick}
          />
        ))}
      </div>
    </ChartFrame>
  );
}
