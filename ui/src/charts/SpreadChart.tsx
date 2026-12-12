import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import { AXIS_PROPS, GRID_PROPS, TOOLTIP_PROPS } from "./chart-style.ts";
import type { SpreadRow } from "./spread.ts";

/** The table's columns: each year's figure, lowest to highest, then the average the other charts show. */
const STATS: Series<SpreadRow>[] = [
  { key: "min", label: "Lowest", colour: "var(--text-secondary)" },
  { key: "lowerQuartile", label: "Lower quartile", colour: "var(--text-secondary)" },
  { key: "median", label: "Median", colour: "var(--text-secondary)" },
  { key: "upperQuartile", label: "Upper quartile", colour: "var(--text-secondary)" },
  { key: "max", label: "Highest", colour: "var(--text-secondary)" },
  { key: "mean", label: "Average", colour: "var(--text-secondary)" },
];

/** Room for each box; its axis is added below it. */
const ROW_HEIGHT = 44;
const AXIS_HEIGHT = 32;
/** The box is this share of its row's height; the whisker caps half of it. */
const BOX_SHARE = 0.55;

/** A step of 1, 2 or 5 times a power of ten, so the axis reads in round numbers. */
function roundStep(rough: number): number {
  if (!(rough > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(rough));
  const scaled = rough / power;
  return (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10) * power;
}

/**
 * Round ticks just past each box's lowest and highest year, one list per
 * box. The axes do not start at zero: what matters here is how far apart the
 * years are, and from zero a spread of a few percent would be too thin to
 * see. Each box is centred on its own values, but every axis covers the same
 * width in the same steps, so a box twice as wide as another varies twice as much.
 */
export function axisTicks(rows: readonly SpreadRow[]): number[][] {
  const widest = Math.max(...rows.map((row) => row.max - row.min));
  // A single year, or years all alike, still get an axis either side of the value.
  const largest = Math.max(...rows.map((row) => Math.abs(row.max)));
  const span = widest || Math.max(largest * 0.1, 1);
  const step = roundStep(span / 4);
  const pad = span * 0.05;
  const firsts = rows.map((row) => Math.floor((row.min - pad) / step) * step);
  const steps = Math.max(
    ...rows.map((row, index) => Math.ceil((row.max + pad - firsts[index]!) / step)),
  );
  return firsts.map((first) =>
    Array.from({ length: steps + 1 }, (_, index) => first + index * step),
  );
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
 * One box and its whiskers. The bar it replaces runs from the lowest year to
 * the highest, so every other number is placed along it in proportion.
 */
function BoxShape({ x = 0, y = 0, width = 0, height = 0, payload, colour }: BoxShapeProps) {
  if (payload === undefined) return null;
  const range = payload.max - payload.min;
  const at = (value: number) => (range > 0 ? x + ((value - payload.min) / range) * width : x);
  const middle = y + height / 2;
  const boxHeight = height * BOX_SHARE;
  const capHeight = boxHeight / 2;
  const left = at(payload.lowerQuartile);
  const right = at(payload.upperQuartile);
  return (
    <g>
      {/* Whiskers: from the lowest year to the highest, with a cap at each end. */}
      <line x1={x} x2={x + width} y1={middle} y2={middle} stroke={colour} strokeWidth={2} />
      {[x, x + width].map((end, index) => (
        <line
          key={index}
          x1={end}
          x2={end}
          y1={middle - capHeight / 2}
          y2={middle + capHeight / 2}
          stroke={colour}
          strokeWidth={2}
        />
      ))}
      {/* The box: the middle half of the years. */}
      <rect
        x={left}
        y={middle - boxHeight / 2}
        width={Math.max(right - left, 2)}
        height={boxHeight}
        rx={4}
        fill={colour}
        fillOpacity={0.25}
        stroke={colour}
        strokeWidth={2}
      />
      {/* The median, across the box. */}
      <line
        x1={at(payload.median)}
        x2={at(payload.median)}
        y1={middle - boxHeight / 2}
        y2={middle + boxHeight / 2}
        stroke={colour}
        strokeWidth={3}
      />
      {/* The average: the figure the table and the other charts show. */}
      <circle
        cx={at(payload.mean)}
        cy={middle}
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

function SpreadTooltip({ active, payload, format }: SpreadTooltipProps) {
  const row = payload?.[0]?.payload;
  if (!active || row === undefined) return null;
  return (
    <div className="spread-tooltip" style={TOOLTIP_PROPS.contentStyle}>
      <p className="spread-tooltip-label">
        {row.label}, {row.years} years
      </p>
      <dl>
        {STATS.map((stat) => (
          <div key={stat.key}>
            <dt>{stat.label}</dt>
            <dd>{format(row[stat.key] as number)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

interface SpreadPlotProps {
  readonly row: SpreadRow;
  /** This box's axis: see axisTicks. */
  readonly ticks: readonly number[];
  readonly title: string;
  readonly colour: string;
  readonly format: (value: number) => string;
  readonly tick: (value: number) => string;
}

/**
 * One box on an axis of its own. A setup's spread can be a few percent of
 * its total, and on an axis shared with a baseline twice the size it would
 * shrink to a line; every axis has the same scale, so widths still compare.
 */
function SpreadPlot({ row, ticks, title, colour, format, tick }: SpreadPlotProps) {
  return (
    <div className="spread-plot">
      {/* Named above its box rather than beside it, so the box keeps the width on a phone. */}
      <p className="spread-label">
        <span className="spread-swatch" style={{ background: colour }} aria-hidden="true" />
        {row.label}
      </p>
      <ResponsiveContainer width="100%" height={ROW_HEIGHT + AXIS_HEIGHT}>
        <BarChart
          data={[row]}
          layout="vertical"
          barCategoryGap={0}
          margin={{ top: 0, right: 24, left: 16, bottom: 0 }}
        >
          <CartesianGrid {...GRID_PROPS} vertical horizontal={false} />
          <XAxis
            type="number"
            {...AXIS_PROPS}
            domain={[ticks[0]!, ticks[ticks.length - 1]!]}
            ticks={ticks as number[]}
            tickFormatter={tick}
            allowDataOverflow
          />
          <YAxis type="category" dataKey="label" hide />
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
 * one scale, so widths compare but levels are read off the axes or the table.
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
  const ticks = axisTicks(rows);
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
      {rows.map((row, index) => (
        <SpreadPlot
          key={row.label}
          row={row}
          ticks={ticks[index]!}
          title={title}
          colour={colours[row.label] ?? "var(--series-1)"}
          format={format}
          tick={tick}
        />
      ))}
      <p className="spread-key">
        Whiskers reach the lowest and highest year, the box holds the middle half of the years, the
        line is the median and the dot is the average. Each has its own axis, on the same scale.
      </p>
    </ChartFrame>
  );
}
