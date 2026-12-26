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

/** A colour for a whole side of the bill, and the shades its price bands run between. */
interface SideColours {
  readonly whole: string;
  readonly lowest: string;
  readonly highest: string;
}
const IMPORT_COLOURS: SideColours = {
  whole: "var(--series-1)",
  lowest: "var(--price-cheapest)",
  highest: "var(--price-dearest)",
};
/** Solar's yellow, as for solar exported on the electricity chart. */
const SOLAR_EXPORT_COLOURS: SideColours = {
  whole: "var(--series-4-pale)",
  lowest: "var(--solar-export-lowest)",
  highest: "var(--solar-export-highest)",
};
/** Green for a battery that sells what it bought. */
const BATTERY_EXPORT_COLOURS: SideColours = {
  whole: "var(--series-6)",
  lowest: "var(--battery-export-lowest)",
  highest: "var(--battery-export-highest)",
};

const importCost: Series<CostRow> = {
  key: "importCost",
  label: "Electricity import",
  colour: IMPORT_COLOURS.whole,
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
const netCost: Series<CostRow> = {
  key: "netCost",
  label: "Net cost",
  colour: "var(--text-primary)",
};

/** How far apart bands are between the two shades, percent: half the way for up to three, or the whole way shared out. */
const bandStep = (count: number) => (count <= 3 ? 50 : 100 / (count - 1));

const shade = ({ lowest, highest }: SideColours, percent: number) =>
  `color-mix(in oklab, ${highest} ${percent}%, ${lowest})`;

/** Import's shade for one of the tariff's bands, darkest for the dearest. A price keeps its shade whichever are used. */
const importColour = (index: number, count: number) =>
  shade(IMPORT_COLOURS, 100 - (count - 1 - index) * bandStep(count));

/** A line of the legend, pixels. */
const LEGEND_LINE_HEIGHT = 24;

/** The names of a dynamic tariff's bands, cheapest first. */
const DYNAMIC_BANDS = ["low", "medium", "high"];

/** "Import at 8.5p/kWh", or for a dynamic tariff "Import at 6p to 28p/kWh (low)". */
function bandLabel(
  side: string,
  { fromPencePerKWh, toPencePerKWh }: PriceBand,
  index: number,
): string {
  return fromPencePerKWh === toPencePerKWh
    ? `${side} at ${formatUnitPrice(fromPencePerKWh)}`
    : `${side} at ${formatWhole(fromPencePerKWh)}p to ${formatWhole(toPencePerKWh)}p/kWh (${DYNAMIC_BANDS[index]})`;
}

const isUsed = (band: PriceBand) => band.monthlyPence.some((pence) => pence !== 0);

/** A series for each price band the home imported in, cheapest first. */
function importSeries({ importBands }: Accounts): Series<CostRow>[] {
  return importBands.flatMap((band, index) =>
    isUsed(band)
      ? [
          {
            key: `import${index}` as const,
            label: bandLabel("Import", band, index),
            colour: importColour(index, importBands.length),
          },
        ]
      : [],
  );
}

/**
 * A series for each price band the home exported in, lowest first. Shades
 * start from the palest of those used, as the darkest yellows look brown.
 */
function exportSeries({ exportBands }: Accounts, colours: SideColours): Series<CostRow>[] {
  return exportBands
    .map((band, index) => ({ band, index }))
    .filter(({ band }) => isUsed(band))
    .map(({ band, index }, position, used) => ({
      key: `export${index}` as const,
      label: bandLabel("Export", band, index),
      colour: shade(colours, position * bandStep(used.length)),
    }));
}

interface CostChartProps {
  readonly accounts: Accounts;
  /** Whether electricity import and export are split by the tariff's price bands, and what to call when that is switched. */
  readonly priceBands: boolean;
  readonly onPriceBands: (split: boolean) => void;
  /** Every fuel the home uses, so a gas boiler and a petrol vehicle are paid for with the electricity. */
  readonly home: WholeHomeTotals | undefined;
}

/** Monthly bills for every fuel: what is paid above zero, export credit below, and the net cost as a line. */
export function CostChart({ accounts, home, priceBands, onPriceBands }: CostChartProps) {
  const rows = costByMonth(accounts, home);
  const present = (series: Series<CostRow>) => rows.some((row) => row[series.key] !== 0);
  const exportColours =
    accounts.annual.solarKWh > 0 ? SOLAR_EXPORT_COLOURS : BATTERY_EXPORT_COLOURS;
  const exportCredit: Series<CostRow> = {
    key: "exportCredit",
    label: "Electricity export",
    colour: exportColours.whole,
  };
  const importBands = importSeries(accounts);
  const exportBands = exportSeries(accounts, exportColours);
  const imports = priceBands && importBands.length > 0 ? importBands : [importCost];
  // From the axis down, lowest price first.
  const exports = (priceBands && exportBands.length > 0 ? exportBands : [exportCredit]).filter(
    present,
  );
  // On a phone each band takes a line of the legend, so the chart grows to leave the plot its height.
  const legendHeight = useNarrow()
    ? (imports.length + Math.max(1, exports.length) - 2) * LEGEND_LINE_HEIGHT
    : 0;
  // Bottom up: standing charges, then electricity import on top of them, cheapest band first.
  // Gas and petrol only where the home still uses them; the electricity bill always.
  const paid = [standingCharge, ...imports, gas, petrol].filter(
    (series) => (series !== gas && series !== petrol) || present(series),
  );
  const top = paid.at(-1)!.key;
  const bottom = exports.at(-1)?.key;
  return (
    <ChartFrame
      title="Net energy expenditure per month"
      rows={rows}
      labelKey="month"
      labelHeading="Month"
      series={[...paid, ...exports, netCost]}
      controls={
        importBands.length + exportBands.length > 0 && (
          <label className="chart-toggle">
            <input
              type="checkbox"
              checked={priceBands}
              onChange={(event) => onPriceBands(event.target.checked)}
            />
            Split electricity by price band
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
                series={[...paid, ...exports]}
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
          {exports.map((bar) => (
            <Bar
              key={bar.key}
              dataKey={(row: CostRow) => row[bar.key]}
              name={bar.label}
              stackId="cost"
              fill={bar.colour}
              stroke="var(--surface)"
              // A bar below zero is drawn from the axis down, so its first two corners are its far end.
              radius={bar.key === bottom ? [4, 4, 0, 0] : undefined}
            />
          ))}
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
