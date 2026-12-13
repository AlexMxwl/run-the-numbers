import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import { AXIS_PROPS, GRID_PROPS, PAIRED_CHART_HEIGHT, TOOLTIP_PROPS } from "./chart-style.ts";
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

/** A step of 1, 2 or 5 times a power of ten, so the axis reads in round numbers. */
function roundStep(rough: number): number {
  if (!(rough > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(rough));
  const scaled = rough / power;
  return (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10) * power;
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
 * tall as another varies twice as much. Each axis is about twice as wide as
 * the widest spread, and each box sits in it as high as its level ranks
 * among the boxes: the costliest at the top, the cheapest at the bottom. So
 * a baseline twice the cost of a setup is never drawn below it.
 */
export function spreadAxes(rows: readonly SpreadRow[]): SpreadAxis[] {
  const widest = Math.max(...rows.map((row) => row.max - row.min));
  // A single year, or years all alike, still get an axis either side of the value.
  const largest = Math.max(...rows.map((row) => Math.abs(row.max)));
  const span = widest || Math.max(largest * 0.1, 1);
  const pad = span * 0.1;
  const rough = span * 2 + pad * 2;
  const step = roundStep(rough / 4);
  const width = Math.ceil(rough / step) * step;
  const middles = rows.map((row) => (row.min + row.max) / 2);
  const lowest = Math.min(...middles);
  const highest = Math.max(...middles);
  return rows.map((row, index) => {
    // 0 for the lowest box, 1 for the highest; a lone box sits in the middle.
    const rank = highest > lowest ? (middles[index]! - lowest) / (highest - lowest) : 0.5;
    const slack = Math.max(0, width - (row.max - row.min) - pad * 2);
    const bottom = row.min - pad - rank * slack;
    const top = bottom + width;
    const ticks: number[] = [];
    for (let tick = Math.ceil(bottom / step) * step; tick <= top + step * 1e-9; tick += step) {
      ticks.push(tick);
    }
    return { domain: [bottom, top], ticks };
  });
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
        {row.label}, {row.years} years
      </p>
      <dl>
        {tooltipOrder(row).map((entry) => (
          <div key={entry.key}>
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
  readonly colour: string;
  readonly format: (value: number) => string;
  readonly tick: (value: number) => string;
}

/**
 * One upright box on an axis of its own. A setup's spread can be a few
 * percent of its total, and on an axis shared with a baseline twice the size
 * it would shrink to a line; every axis has the same scale, so heights still compare.
 */
function SpreadPlot({ row, axis, title, colour, format, tick }: SpreadPlotProps) {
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
            width={56}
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
  /** Added to the table's headings. Leave out when `tableFormat` shows it, as £ does. */
  readonly unit?: string;
  readonly rows: readonly SpreadRow[];
  /** A colour for each box, by its label. */
  readonly colours: Readonly<Record<string, string>>;
  /** For the tooltip, with its unit. */
  readonly format: (value: number) => string;
  /** For the table, whose headings carry the unit. */
  readonly tableFormat?: (value: number) => string;
  readonly tick: (value: number) => string;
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
}: SpreadChartProps) {
  const axes = spreadAxes(rows);
  return (
    <ChartFrame
      title={title}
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
            colour={colours[row.label] ?? "var(--series-1)"}
            format={format}
            tick={tick}
          />
        ))}
      </div>
    </ChartFrame>
  );
}
