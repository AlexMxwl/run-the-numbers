/**
 * The emissions charts for marginal accounting. It only says what changes
 * against the baseline, so these draw the change, not what each home emits.
 */
import type {
  Accounts,
  BaselineComparison,
  EmissionLine,
  FuelUse,
  LifecycleCarbon,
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
import { MONTH_NAMES, formatFineTonnes, formatTonnesTick, formatWhole } from "#src/format.ts";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import { LINES, LINE_LABELS, ManufacturingToggle, USAGE } from "./EmissionsChart.tsx";
import { type PaybackRow, PaybackView, type Wording, itemised } from "./PaybackChart.tsx";
import { StackTooltip } from "./StackTooltip.tsx";
import {
  AXIS_PROPS,
  CHART_HEIGHT,
  GRID_PROPS,
  LEGEND_PROPS,
  MAX_BAR_WIDTH,
  TOOLTIP_PROPS,
  axisTitle,
} from "./chart-style.ts";

/** A month's change in emissions against the baseline, kgCO2e: above zero is more, below is less. */
export interface CarbonChangeRow {
  readonly month: string;
  /** From importing more electricity than the baseline, or less. */
  readonly imports: number;
  /** The credit for exports: zero or below. */
  readonly exports: number;
  readonly gas: number;
  readonly petrol: number;
  /** All of them together. */
  readonly net: number;
}

/**
 * Each month's change, source by source.
 *
 * @param accounts The setup's, counted at the margin.
 * @param comparison Both sides counted at the margin, against the ranking's baseline.
 */
export function carbonChangeByMonth(
  accounts: Accounts,
  { baseline, system }: BaselineComparison,
): CarbonChangeRow[] {
  return accounts.monthly.map((totals, index) => {
    const kg = (fuel: FuelUse | null) => fuel?.monthlyCarbonKg[index] ?? 0;
    const imports = totals.carbonKg + totals.exportCarbonCreditKg - kg(baseline.electricity);
    // Not −0, which would be written with its sign.
    const exports = 0 - totals.exportCarbonCreditKg;
    const gas = kg(system.gas) - kg(baseline.gas);
    const petrol = kg(system.petrol) - kg(baseline.petrol);
    return {
      month: MONTH_NAMES[index]!,
      imports,
      exports,
      gas,
      petrol,
      net: imports + exports + gas + petrol,
    };
  });
}

const PARTS: readonly Series<CarbonChangeRow>[] = [
  { key: "imports", label: "Electricity import", colour: "var(--series-1)" },
  { key: "exports", label: "Electricity export", colour: "var(--series-4)" },
  { key: "gas", label: "Gas", colour: "var(--series-2)" },
  { key: "petrol", label: "Petrol", colour: "var(--series-3)" },
];

const NET: Series<CarbonChangeRow> = {
  key: "net",
  label: "Net change",
  colour: "var(--text-primary)",
};

/** How each month's emissions change against the baseline: more above zero, less below, and the net as a line. */
export function CarbonChangeChart({
  accounts,
  comparison,
}: {
  readonly accounts: Accounts;
  readonly comparison: BaselineComparison;
}) {
  const rows = carbonChangeByMonth(accounts, comparison);
  const parts = PARTS.filter((part) => rows.some((row) => Math.abs(row[part.key] as number) > 0));
  return (
    <ChartFrame
      title="Change in carbon emissions per month"
      unit="kgCO2e"
      rows={rows}
      labelKey="month"
      labelHeading="Month"
      series={[...parts, NET]}
      format={formatWhole}
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <ComposedChart
          data={rows}
          stackOffset="sign"
          maxBarSize={MAX_BAR_WIDTH}
          margin={{ top: 8, right: 8, left: 8, bottom: 0 }}
        >
          <CartesianGrid {...GRID_PROPS} />
          <XAxis dataKey="month" {...AXIS_PROPS} />
          <YAxis
            {...AXIS_PROPS}
            tickFormatter={formatWhole}
            width={64}
            label={axisTitle("kgCO2e")}
          />
          <ReferenceLine y={0} stroke="var(--chart-axis)" />
          <Tooltip
            {...TOOLTIP_PROPS}
            content={(props) => (
              <StackTooltip
                active={props.active}
                row={props.payload?.[0]?.payload as CarbonChangeRow | undefined}
                labelKey="month"
                series={parts}
                format={(kg) => `${formatWhole(kg)} kgCO₂e`}
                totalLabel={NET.label}
              />
            )}
          />
          <Legend {...LEGEND_PROPS} />
          {parts.map((part) => (
            <Bar
              key={part.key}
              dataKey={part.key}
              name={part.label}
              stackId="carbon"
              fill={part.colour}
              stroke="var(--surface)"
            />
          ))}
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
  );
}

/**
 * Day one and each year: the emissions the setup adds against the baseline,
 * those it avoids, and the carbon saved so far. Without manufacturing, only
 * the energy used is counted.
 */
export function carbonSavedRows(lifecycle: LifecycleCarbon, manufacturing = true): PaybackRow[] {
  const lines = LINES.filter((line) => manufacturing || USAGE.has(line));
  let balance = 0;
  return lifecycle.yearlyEmissions.map(({ system, baseline }, index) => {
    const change = Object.fromEntries(
      lines.map((line) => [line, system[line] - baseline[line]]),
    ) as Record<EmissionLine, number>;
    const sum = (sign: 1 | -1) =>
      lines.reduce((total, line) => total + Math.max(0, sign * change[line]), 0);
    const added = sum(1);
    const avoided = sum(-1);
    balance += avoided - added;
    return {
      year: index === 0 ? "Day one" : `Year ${index}`,
      outgoings: 0 - added,
      savings: avoided,
      balance,
      spent: itemised(change, lines, LINE_LABELS, 1),
      saved: itemised(change, lines, LINE_LABELS, -1),
    };
  });
}

const CARBON: Wording = {
  outgoings: "Emissions added",
  savings: "Emissions avoided",
  balance: "Carbon saved so far",
  format: formatFineTonnes,
  unit: "tCO2e",
  tick: formatTonnesTick,
  axis: "tCO2e",
};

/** The carbon saved against the baseline, year by year: where the line crosses zero, making the devices is paid back. */
export function CarbonSavedChart({
  lifecycle,
  periodYears,
  manufacturing,
  onManufacturing,
}: {
  readonly lifecycle: LifecycleCarbon;
  readonly periodYears: number;
  /** Count the carbon of making devices, as well as of the energy used. */
  readonly manufacturing: boolean;
  readonly onManufacturing: (included: boolean) => void;
}) {
  return (
    <PaybackView
      title={`Carbon saved over ${periodYears} years`}
      rows={carbonSavedRows(lifecycle, manufacturing)}
      wording={CARBON}
      controls={<ManufacturingToggle included={manufacturing} onChange={onManufacturing} />}
    />
  );
}
