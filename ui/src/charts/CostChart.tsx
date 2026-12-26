import type { Accounts, PriceBand, WholeHomeTotals } from "@rtn/domain";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatUnitPrice, formatWhole, formatWholePounds } from "#src/format.ts";
import { useNarrow } from "#src/use-narrow.ts";
import { ChartFrame, type Series } from "./ChartFrame.tsx";
import {
  AXIS_PROPS,
  CHART_HEIGHT,
  GRID_PROPS,
  LEGEND_PROPS,
  MAX_BAR_WIDTH,
  TOOLTIP_PROPS,
} from "./chart-style.ts";
import { StackTooltip } from "./StackTooltip.tsx";
import { type CostRow, costByMonth } from "./monthly.ts";

const importCost: Series<CostRow> = {
  key: "importCost",
  label: "Electricity import",
  colour: "var(--series-1)",
};
/** In a shade of electricity's blue. A gas standing charge, where there is one, is counted with it. */
const standingCharge: Series<CostRow> = {
  key: "standingCharge",
  label: "Standing charges",
  colour: "var(--standing-charge)",
};
/** Gas burned, for a home that still heats with a boiler. Its standing charge is with the electricity's. */
// Gas and petrol in the same colours as in the carbon and baseline charts.
const gas: Series<CostRow> = { key: "gas", label: "Gas", colour: "var(--series-2)" };
const petrol: Series<CostRow> = { key: "petrol", label: "Petrol", colour: "var(--series-3)" };
/** Solar's yellow, as for solar exported on the electricity chart; green for a battery that sells what it bought. */
const exportSeries = ({ annual }: Accounts): Series<CostRow> => ({
  key: "exportCredit",
  label: "Electricity export",
  colour: annual.solarKWh > 0 ? "var(--series-4-pale)" : "var(--series-6)",
});
const netCost: Series<CostRow> = {
  key: "netCost",
  label: "Net cost",
  colour: "var(--text-primary)",
};

/**
 * Electricity's blue for one of a tariff's price bands: palest for the
 * cheapest, darkest for the most expensive.
 */
function bandColour(index: number, count: number): string {
  // Up to three bands are half the way apart; more share out the whole way.
  const apart = count <= 3 ? 50 : 100 / (count - 1);
  const strength = 100 - (count - 1 - index) * apart;
  return `color-mix(in oklab, var(--price-dearest) ${strength}%, var(--price-cheapest))`;
}

/** A line of the legend, pixels. */
const LEGEND_LINE_HEIGHT = 24;

/** The names of a dynamic tariff's bands, cheapest first. */
const DYNAMIC_BANDS = ["low", "medium", "high"];

/** "Electricity at 8.5p/kWh", or for a dynamic tariff "Electricity at 6p to 28p/kWh (low)". */
function bandLabel({ fromPencePerKWh, toPencePerKWh }: PriceBand, index: number): string {
  return fromPencePerKWh === toPencePerKWh
    ? `Electricity at ${formatUnitPrice(fromPencePerKWh)}`
    : `Electricity at ${formatWhole(fromPencePerKWh)}p to ${formatWhole(toPencePerKWh)}p/kWh (${DYNAMIC_BANDS[index]})`;
}

/** A series for each price band the home imported in, cheapest first. Each keeps its colour whichever are used. */
function bandSeries({ priceBands }: Accounts): Series<CostRow>[] {
  return priceBands.flatMap((band, index) =>
    band.monthlyCostPence.some((pence) => pence !== 0)
      ? [
          {
            key: `band${index}` as const,
            label: bandLabel(band, index),
            colour: bandColour(index, priceBands.length),
          },
        ]
      : [],
  );
}

interface CostChartProps {
  readonly accounts: Accounts;
  /** Whether electricity import is split by the tariff's price bands, and what to call when that is switched. */
  readonly priceBands: boolean;
  readonly onPriceBands: (split: boolean) => void;
  /** Every fuel the home uses, so a gas boiler and a petrol vehicle are paid for with the electricity. */
  readonly home: WholeHomeTotals | undefined;
}

/** Monthly bills for every fuel: what is paid above zero, export credit below, and the net cost as a line. */
export function CostChart({ accounts, home, priceBands, onPriceBands }: CostChartProps) {
  const rows = costByMonth(accounts, home);
  const present = (series: Series<CostRow>) => rows.some((row) => row[series.key] !== 0);
  const bands = bandSeries(accounts);
  const imports = priceBands && bands.length > 0 ? bands : [importCost];
  // On a phone each band takes a line of the legend, so the chart grows to leave the plot its height.
  const legendHeight = useNarrow() ? (imports.length - 1) * LEGEND_LINE_HEIGHT : 0;
  // Bottom up: standing charges, then electricity import on top of them, cheapest band first.
  // Gas and petrol only where the home still uses them; the electricity bill always.
  const paid = [standingCharge, ...imports, gas, petrol].filter(
    (series) => (series !== gas && series !== petrol) || present(series),
  );
  const exportCredit = exportSeries(accounts);
  const credited = present(exportCredit);
  const series = [...paid, ...(credited ? [exportCredit] : []), netCost];
  const top = paid.at(-1)!.key;
  return (
    <ChartFrame
      title="Net energy expenditure per month"
      rows={rows}
      labelKey="month"
      labelHeading="Month"
      series={series}
      controls={
        bands.length > 0 && (
          <label className="chart-toggle">
            <input
              type="checkbox"
              checked={priceBands}
              onChange={(event) => onPriceBands(event.target.checked)}
            />
            Split electricity import by price band
          </label>
        )
      }
      format={formatWholePounds}
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT + legendHeight}>
        <ComposedChart
          maxBarSize={MAX_BAR_WIDTH}
          data={rows}
          stackOffset="sign"
          margin={{ top: 8, right: 8, left: 8, bottom: 0 }}
        >
          <CartesianGrid {...GRID_PROPS} />
          <XAxis dataKey="month" {...AXIS_PROPS} />
          <YAxis {...AXIS_PROPS} tickFormatter={(value: number) => `£${value}`} width={56} />
          <Tooltip
            {...TOOLTIP_PROPS}
            content={(props) => (
              <StackTooltip
                active={props.active}
                row={props.payload?.[0]?.payload as CostRow | undefined}
                labelKey="month"
                series={credited ? [...paid, exportCredit] : paid}
                format={formatWholePounds}
                totalLabel={netCost.label}
              />
            )}
          />
          <Legend {...LEGEND_PROPS} />
          {paid.map((bar) => (
            <Bar
              key={bar.key}
              dataKey={(row: CostRow) => row[bar.key]}
              name={bar.label}
              stackId="cost"
              fill={bar.colour}
              stroke="var(--surface)"
              radius={bar.key === top ? [4, 4, 0, 0] : undefined}
            />
          ))}
          {credited && (
            <Bar
              dataKey={(row: CostRow) => row.exportCredit}
              name={exportCredit.label}
              stackId="cost"
              fill={exportCredit.colour}
              stroke="var(--surface)"
              radius={[0, 0, 4, 4]}
            />
          )}
          <Line
            dataKey={netCost.key}
            name={netCost.label}
            stroke={netCost.colour}
            strokeWidth={2}
            dot={{ r: 4, fill: netCost.colour, stroke: "var(--surface)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
