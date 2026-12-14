import type {
  CarbonBreakdown,
  CarbonLine,
  CostBreakdown,
  CostLine,
  LifecycleCarbon,
  LifetimeCosts,
} from "@rtn/domain";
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
import { formatTonnes, formatWholePounds } from "#src/format.ts";
import { Subscripted } from "#src/Subscripted.tsx";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import {
  AXIS_PROPS,
  CHART_HEIGHT,
  GRID_PROPS,
  LEGEND_PROPS,
  MAX_BAR_WIDTH,
} from "./chart-style.ts";

/** Each line of the breakdown, named as the tooltip lists it. */
const LINE_LABELS: Record<CostLine, string> = {
  solar: "Solar panels",
  inverter: "Replacement inverter",
  battery: "Battery",
  heatPump: "Heat pump",
  grant: "Heat pump grant",
  charger: "EV charger",
  ev: "Electric vehicle",
  evGrant: "Electric car grant",
  boiler: "Boiler not bought",
  petrolCar: "Petrol car not bought",
  evResale: "EV sold or kept",
  evRunning: "EV running costs",
  petrolCarRunning: "Petrol car running costs not paid",
  petrolCarSold: "Today's petrol car sold",
  petrolCarResale: "Petrol car sales not made",
  energy: "Energy savings",
  leftOver: "Life left in the devices",
};

const LINES = Object.keys(LINE_LABELS) as CostLine[];

/** Each line of the carbon breakdown against the baseline, named as the tooltip lists it. */
const CARBON_LINE_LABELS: Record<CarbonLine, string> = {
  solar: "Solar panels",
  inverter: "Replacement inverter",
  battery: "Battery",
  heatPump: "Heat pump",
  charger: "EV charger",
  ev: "Electric vehicle",
  boiler: "Boiler not made",
  petrolCar: "Petrol car not made",
  operational: "Saved in use",
  leftOver: "Life left in the devices",
};

const CARBON_LINES = Object.keys(CARBON_LINE_LABELS) as CarbonLine[];

export interface PaybackRow {
  /** "Day one", then "Year 1" and so on. */
  readonly year: string;
  /** Money out (or carbon emitted) during the year, drawn below zero: zero or less. */
  readonly outgoings: number;
  /** Money saved or credited (or carbon saved) during the year, drawn above zero: zero or more. */
  readonly savings: number;
  /** Everything saved less everything spent, at the end of the year. */
  readonly balance: number;
  /** What went out, and what came in, line by line, largest first. For the tooltip. */
  readonly spent: readonly PaybackItem[];
  readonly saved: readonly PaybackItem[];
}

/** One line of a year: pounds, or kgCO2e for carbon. */
interface PaybackItem {
  readonly label: string;
  readonly amount: number;
}

const byLargest = (a: PaybackItem, b: PaybackItem) => b.amount - a.amount;

/** The lines on one side of a year's breakdown, as positive amounts. Anything under half a unit is left out. */
function itemised<Line extends string>(
  breakdown: Readonly<Record<Line, number>>,
  lines: readonly Line[],
  labels: Readonly<Record<Line, string>>,
  sign: 1 | -1,
): PaybackItem[] {
  return lines
    .filter((line) => sign * breakdown[line] >= 0.5)
    .map((line) => ({ label: labels[line], amount: sign * breakdown[line] }))
    .sort(byLargest);
}

function rowsFrom<Line extends string>(
  yearly: readonly Readonly<Record<Line, number>>[],
  positions: readonly number[],
  lines: readonly Line[],
  labels: Readonly<Record<Line, string>>,
): PaybackRow[] {
  return yearly.map((breakdown, index) => {
    const spent = itemised(breakdown, lines, labels, 1);
    const saved = itemised(breakdown, lines, labels, -1);
    return {
      year: index === 0 ? "Day one" : `Year ${index}`,
      outgoings: -spent.reduce((sum, item) => sum + item.amount, 0),
      savings: saved.reduce((sum, item) => sum + item.amount, 0),
      balance: positions[index]!,
      spent,
      saved,
    };
  });
}

/** Day one and each year: its outgoings, its savings and the balance at its end. */
export function paybackRows(lifetime: LifetimeCosts): PaybackRow[] {
  return rowsFrom<CostLine>(
    lifetime.yearlyBreakdown satisfies readonly CostBreakdown[],
    lifetime.yearlyPositionPounds,
    LINES,
    LINE_LABELS,
  );
}

/** The same for carbon against the baseline, in kgCO2e: carbon emitted, carbon saved and the reduction so far. */
export function carbonPaybackRows(lifecycle: LifecycleCarbon): PaybackRow[] {
  return rowsFrom<CarbonLine>(
    lifecycle.yearlyBreakdown satisfies readonly CarbonBreakdown[],
    lifecycle.yearlyReductionKg,
    CARBON_LINES,
    CARBON_LINE_LABELS,
  );
}

/** What each part of the chart is called, and how its figures are written. */
interface Wording {
  readonly outgoings: string;
  readonly savings: string;
  readonly balance: string;
  /** A figure in full, for the tooltip and the table. */
  readonly format: (amount: number) => string;
  /** Shown after each figure in the tooltip, and on the table's headings. Left out for £, which format shows. */
  readonly unit?: string;
  /** A figure short enough for the axis. */
  readonly tick: (amount: number) => string;
}

/** "£1.2k", "−£35k": short enough for the axis. */
function poundsTick(pounds: number): string {
  const thousands = pounds / 1000;
  const text = `£${Math.abs(thousands) >= 10 || thousands === Math.round(thousands) ? Math.round(Math.abs(thousands)) : Math.abs(thousands).toFixed(1)}k`;
  return pounds < 0 ? `−${text}` : text;
}

/** "12t", "−3.5t": tonnes, short enough for the axis. */
function tonnesTick(kg: number): string {
  const tonnes = kg / 1000;
  const text = `${Math.abs(tonnes) >= 10 || tonnes === Math.round(tonnes) ? Math.round(Math.abs(tonnes)) : Math.abs(tonnes).toFixed(1)}t`;
  return kg < 0 ? `−${text}` : text;
}

const MONEY: Wording = {
  outgoings: "Outgoings",
  savings: "Savings and credits",
  balance: "Net balance",
  format: formatWholePounds,
  tick: poundsTick,
};

const CARBON: Wording = {
  outgoings: "Carbon emitted",
  savings: "Carbon saved and credited",
  balance: "Net reduction",
  format: formatTonnes,
  unit: "tCO2e",
  tick: tonnesTick,
};

/** A figure with its unit, if it has one, the 2 in CO₂ set small. */
function Amount({ amount, wording }: { readonly amount: number; readonly wording: Wording }) {
  const text = wording.format(amount);
  // One span, so the tooltip's row keeps the figure together at its right.
  return (
    <span>
      <Subscripted text={wording.unit === undefined ? text : `${text} ${wording.unit}`} />
    </span>
  );
}

function Items({
  title,
  items,
  wording,
}: {
  readonly title: string;
  readonly items: readonly PaybackItem[];
  readonly wording: Wording;
}) {
  if (items.length === 0) return null;
  return (
    <>
      <dt className="payback-tooltip-heading">{title}</dt>
      {items.map((item) => (
        <dd key={item.label}>
          <span>{item.label}</span> <Amount amount={item.amount} wording={wording} />
        </dd>
      ))}
    </>
  );
}

/** What went out and came in during the year hovered, line by line, and the balance after it. */
function PaybackTooltip({
  active,
  payload,
  wording,
}: {
  readonly active?: boolean;
  readonly payload?: readonly { readonly payload?: PaybackRow }[];
  readonly wording: Wording;
}) {
  const row = payload?.[0]?.payload;
  if (!active || row === undefined) return null;
  return (
    <div className="payback-tooltip">
      <p className="payback-tooltip-title">{row.year}</p>
      <dl>
        <Items title={wording.outgoings} items={row.spent} wording={wording} />
        <Items title={wording.savings} items={row.saved} wording={wording} />
        <dt className="payback-tooltip-heading">{wording.balance}</dt>
        <dd>
          <span>At the end of {row.year === "Day one" ? "day one" : row.year.toLowerCase()}</span>{" "}
          <Amount amount={row.balance} wording={wording} />
        </dd>
      </dl>
    </div>
  );
}

/** Out and in, year by year, with the running balance: where the line crosses zero it has paid back. */
function PaybackView({
  title,
  rows,
  wording,
}: {
  readonly title: string;
  readonly rows: readonly PaybackRow[];
  readonly wording: Wording;
}) {
  const outgoings: Series<PaybackRow> = {
    key: "outgoings",
    label: wording.outgoings,
    colour: "var(--series-2)",
  };
  const savings: Series<PaybackRow> = {
    key: "savings",
    label: wording.savings,
    colour: "var(--series-1)",
  };
  const balance: Series<PaybackRow> = {
    key: "balance",
    label: wording.balance,
    colour: "var(--text-primary)",
  };
  return (
    <ChartFrame
      title={title}
      rows={rows}
      labelKey="year"
      labelHeading="Year"
      series={[outgoings, savings, balance]}
      format={wording.format}
      unit={wording.unit}
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT + 40}>
        <ComposedChart
          data={[...rows]}
          stackOffset="sign"
          maxBarSize={MAX_BAR_WIDTH}
          margin={{ top: 8, right: 8, left: 8, bottom: 0 }}
        >
          <CartesianGrid {...GRID_PROPS} />
          <XAxis
            dataKey="year"
            {...AXIS_PROPS}
            tickFormatter={(year: string) => (year === "Day one" ? "0" : year.slice(5))}
          />
          <YAxis {...AXIS_PROPS} tickFormatter={wording.tick} width={56} />
          <ReferenceLine y={0} stroke="var(--chart-axis)" />
          <Tooltip
            content={<PaybackTooltip wording={wording} />}
            cursor={{ fill: "var(--chart-hover)" }}
          />
          <Legend {...LEGEND_PROPS} />
          <Bar
            dataKey={outgoings.key}
            name={outgoings.label}
            stackId="flows"
            fill={outgoings.colour}
            radius={[0, 0, 4, 4]}
          />
          <Bar
            dataKey={savings.key}
            name={savings.label}
            stackId="flows"
            fill={savings.colour}
            radius={[4, 4, 0, 0]}
          />
          <Line
            dataKey={balance.key}
            name={balance.label}
            stroke={balance.colour}
            strokeWidth={2}
            dot={{ r: 3, fill: balance.colour, stroke: "var(--surface)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

interface PaybackChartProps {
  readonly lifetime: LifetimeCosts;
  readonly periodYears: number;
}

/**
 * The money out and in, year by year, with the running balance: where the
 * line crosses zero the setup has paid for itself.
 */
export function PaybackChart({ lifetime, periodYears }: PaybackChartProps) {
  return (
    <PaybackView
      title={`Payback over ${periodYears} years`}
      rows={paybackRows(lifetime)}
      wording={MONEY}
    />
  );
}

interface CarbonPaybackChartProps {
  readonly lifecycle: LifecycleCarbon;
  readonly periodYears: number;
}

/**
 * The carbon of making the setup's devices against the carbon it saves, year
 * by year, with the running reduction against the baseline: where the line
 * crosses zero the setup has paid back its embodied carbon.
 */
export function CarbonPaybackChart({ lifecycle, periodYears }: CarbonPaybackChartProps) {
  return (
    <PaybackView
      title={`Carbon payback over ${periodYears} years`}
      rows={carbonPaybackRows(lifecycle)}
      wording={CARBON}
    />
  );
}
