import type { CostBreakdown, CostLine, LifetimeCosts } from "@rtn/domain";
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
import { formatDecimal, formatWholePounds } from "#src/format.ts";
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
  boiler: "Boiler not bought",
  petrolCar: "Petrol car not bought",
  energy: "Energy savings",
  leftOver: "Life left in the devices",
};

const LINES = Object.keys(LINE_LABELS) as CostLine[];

export interface PaybackRow {
  /** "Day one", then "Year 1" and so on. */
  readonly year: string;
  /** Money out during the year, drawn below zero: zero or less. */
  readonly outgoings: number;
  /** Money saved or credited during the year, drawn above zero: zero or more. */
  readonly savings: number;
  /** Everything saved less everything spent, at the end of the year. */
  readonly balance: number;
  /** What went out, and what came in, line by line, largest first. For the tooltip. */
  readonly spent: readonly { readonly label: string; readonly pounds: number }[];
  readonly saved: readonly { readonly label: string; readonly pounds: number }[];
}

const byLargest = (a: { pounds: number }, b: { pounds: number }) => b.pounds - a.pounds;

function itemised(breakdown: CostBreakdown, sign: 1 | -1) {
  return LINES.filter((line) => sign * breakdown[line] >= 0.5)
    .map((line) => ({ label: LINE_LABELS[line], pounds: sign * breakdown[line] }))
    .sort(byLargest);
}

/** Day one and each year: its outgoings, its savings and the balance at its end. */
export function paybackRows(lifetime: LifetimeCosts): PaybackRow[] {
  return lifetime.yearlyBreakdown.map((breakdown, index) => {
    const spent = itemised(breakdown, 1);
    const saved = itemised(breakdown, -1);
    return {
      year: index === 0 ? "Day one" : `Year ${index}`,
      outgoings: -spent.reduce((sum, item) => sum + item.pounds, 0),
      savings: saved.reduce((sum, item) => sum + item.pounds, 0),
      balance: lifetime.yearlyPositionPounds[index]!,
      spent,
      saved,
    };
  });
}

const OUTGOINGS: Series<PaybackRow> = {
  key: "outgoings",
  label: "Outgoings",
  colour: "var(--series-2)",
};
const SAVINGS: Series<PaybackRow> = {
  key: "savings",
  label: "Savings and credits",
  colour: "var(--series-1)",
};
const BALANCE: Series<PaybackRow> = {
  key: "balance",
  label: "Net balance",
  colour: "var(--text-primary)",
};

/** "£1.2k", "−£35k": short enough for the axis. */
function tick(pounds: number): string {
  const thousands = pounds / 1000;
  const text = `£${Math.abs(thousands) >= 10 || thousands === Math.round(thousands) ? Math.round(Math.abs(thousands)) : Math.abs(thousands).toFixed(1)}k`;
  return pounds < 0 ? `−${text}` : text;
}

function Items({ title, items }: { readonly title: string; readonly items: PaybackRow["spent"] }) {
  if (items.length === 0) return null;
  return (
    <>
      <dt className="payback-tooltip-heading">{title}</dt>
      {items.map((item) => (
        <dd key={item.label}>
          <span>{item.label}</span> <span>{formatWholePounds(item.pounds)}</span>
        </dd>
      ))}
    </>
  );
}

/** What went out and came in during the year hovered, line by line, and the balance after it. */
function PaybackTooltip({
  active,
  payload,
}: {
  readonly active?: boolean;
  readonly payload?: readonly { readonly payload?: PaybackRow }[];
}) {
  const row = payload?.[0]?.payload;
  if (!active || row === undefined) return null;
  return (
    <div className="payback-tooltip">
      <p className="payback-tooltip-title">{row.year}</p>
      <dl>
        <Items title="Outgoings" items={row.spent} />
        <Items title="Savings and credits" items={row.saved} />
        <dt className="payback-tooltip-heading">Net balance</dt>
        <dd>
          <span>At the end of {row.year === "Day one" ? "day one" : row.year.toLowerCase()}</span>{" "}
          <span>{formatWholePounds(row.balance)}</span>
        </dd>
      </dl>
    </div>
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
  const rows = paybackRows(lifetime);
  const years = lifetime.paybackYears;
  const payback =
    years === null
      ? `not paid back within ${periodYears} years`
      : years === 0
        ? "paid back at once"
        : `paid back in ${formatDecimal(years)} years`;
  const net = lifetime.netSavingPounds;
  const title = (
    <>
      Payback over {periodYears} years
      <span className="chart-subtitle">
        {payback.charAt(0).toUpperCase() + payback.slice(1)}, net {net >= 0 ? "saving" : "loss"} of{" "}
        {formatWholePounds(Math.abs(net))}
      </span>
    </>
  );
  return (
    <ChartFrame
      title={title}
      rows={rows}
      labelKey="year"
      labelHeading="Year"
      series={[OUTGOINGS, SAVINGS, BALANCE]}
      format={formatWholePounds}
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT + 40}>
        <ComposedChart
          data={rows}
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
          <YAxis {...AXIS_PROPS} tickFormatter={tick} width={56} />
          <ReferenceLine y={0} stroke="var(--chart-axis)" />
          <Tooltip content={<PaybackTooltip />} cursor={{ fill: "var(--chart-hover)" }} />
          <Legend {...LEGEND_PROPS} />
          <Bar
            dataKey={OUTGOINGS.key}
            name={OUTGOINGS.label}
            stackId="money"
            fill={OUTGOINGS.colour}
            radius={[0, 0, 4, 4]}
          />
          <Bar
            dataKey={SAVINGS.key}
            name={SAVINGS.label}
            stackId="money"
            fill={SAVINGS.colour}
            radius={[4, 4, 0, 0]}
          />
          <Line
            dataKey={BALANCE.key}
            name={BALANCE.label}
            stroke={BALANCE.colour}
            strokeWidth={2}
            dot={{ r: 3, fill: BALANCE.colour, stroke: "var(--surface)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
