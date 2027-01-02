import type { ScenarioResult } from "@rtn/worker";
import { formatFineTonnes, formatTonnesTick, formatWhole, formatWholePounds } from "#src/format.ts";
import { BASELINE_COLOUR } from "./chart-style.ts";
import { BASELINE_NAME, SYSTEM_NAME } from "./comparison.ts";
import { SpreadChart } from "./SpreadChart.tsx";
import {
  GENERATION_NAME,
  USE_NAME,
  carbonSpread,
  costSpread,
  electricitySpread,
} from "./spread.ts";

/** The baseline in grey, so the setup's own spread stands out beside it. */
const SETUP_COLOURS = {
  [BASELINE_NAME]: BASELINE_COLOUR,
  [SYSTEM_NAME]: "var(--series-1)",
};
/** As in the electricity chart: use in blue, solar in yellow. */
const ELECTRICITY_COLOURS = { [USE_NAME]: "var(--series-1)", [GENERATION_NAME]: "var(--series-4)" };

interface YearToYearChartProps {
  readonly measure: "cost" | "carbon" | "electricity";
  /** The setup's run in each year of weather. */
  readonly years: readonly ScenarioResult[];
  /** The baseline's run in the same years; left out for the baseline itself. */
  readonly baselineYears?: readonly ScenarioResult[];
  /** What to call the setup's own box. */
  readonly name?: string;
  /** Spaces between the gridlines of the yearly chart beside it, for these to line up with. */
  readonly intervals?: number;
}

/** How much a setup's yearly cost, carbon or electricity varies with the weather. */
export function YearToYearChart({
  measure,
  years,
  baselineYears,
  name = SYSTEM_NAME,
  intervals,
}: YearToYearChartProps) {
  const count = years.length;
  if (measure === "cost") {
    return (
      <SpreadChart
        title="Range in net energy expenditure due to weather fluctuations"
        rows={costSpread(years, baselineYears, name)}
        colours={SETUP_COLOURS}
        format={formatWholePounds}
        tick={(value) => `£${formatWhole(value)}`}
        intervals={intervals}
      />
    );
  }
  if (measure === "carbon") {
    return (
      <SpreadChart
        title="Range in carbon emissions due to weather fluctuations"
        unit="tCO2e"
        rows={carbonSpread(years, baselineYears, name)}
        colours={SETUP_COLOURS}
        format={(kg) => `${formatFineTonnes(kg)} tCO₂e`}
        tableFormat={formatFineTonnes}
        tick={formatTonnesTick}
        intervals={intervals}
      />
    );
  }
  const rows = electricitySpread(years);
  return (
    <SpreadChart
      title={
        rows.length > 1
          ? `Electricity use and generation per year, over ${count} years of weather`
          : `Electricity use per year, over ${count} years of weather`
      }
      unit="kWh"
      rows={rows}
      colours={ELECTRICITY_COLOURS}
      format={(value) => `${formatWhole(value)} kWh`}
      tableFormat={formatWhole}
      tick={formatWhole}
      intervals={intervals}
    />
  );
}
