import type {
  Accounts,
  BaselineComparison,
  CarbonAccounting,
  LifecycleCarbon,
  LifetimeCosts,
  WholeHomeTotals,
} from "@rtn/domain";
import type { ScenarioResult } from "@rtn/worker";
import { useEffect, useRef, useState } from "react";
import { formatMs } from "#src/format.ts";
import { CarbonChangeChart, CarbonSavedChart } from "./CarbonChangeCharts.tsx";
import { CarbonChart } from "./CarbonChart.tsx";
import { ComparisonChart } from "./ComparisonChart.tsx";
import { BASELINE_NAME, SYSTEM_NAME } from "./comparison.ts";
import { CostChart } from "./CostChart.tsx";
import { AnnualEnergyChart, EnergyChart } from "./EnergyChart.tsx";
import { EmissionsChart } from "./EmissionsChart.tsx";
import { PaybackChart } from "./PaybackChart.tsx";
import { ElectricityRangeNote, SetupRangeNote } from "./RangeNote.tsx";
import { carbonSpread, costSpread, generationSpread, useSpread } from "./spread.ts";
import { YearToYearChart } from "./YearToYearChart.tsx";

/** Which charts to show: the ones that go with the results tab that is open. */
export type ChartSet = "costs" | "emissions" | "self-sufficiency";

interface ChartsProps {
  readonly show: ChartSet;
  /** How the accounts, comparison and lifecycle carbon given count electricity's carbon, which decides the emissions charts. */
  readonly carbonAccounting: CarbonAccounting;
  readonly accounts: Accounts;
  /** Whole-home comparison with the baseline (a gas boiler and petrol vehicle), when the run asked for one. */
  readonly comparison: BaselineComparison | undefined;
  /** Every fuel this setup uses, for the cost and carbon charts. Given even where the comparison is not shown. */
  readonly home: WholeHomeTotals | undefined;
  /** performance.now() when these accounts were asked for: a run finished or a row was clicked. */
  readonly requestedAt: number;
  /** What the setup costs and saves over the years compared, when there is anything to show. */
  readonly lifetime?: { readonly costs: LifetimeCosts; readonly periodYears: number };
  /** The setup's carbon over the same years, embodied and in use, against the baseline's. */
  readonly lifecycle?: { readonly carbon: LifecycleCarbon; readonly periodYears: number };
  /** Whether the cumulative emissions chart counts making the devices, and what to call when that is switched. */
  readonly manufacturing: boolean;
  readonly onManufacturing: (included: boolean) => void;
  /** Whether the monthly cost chart splits electricity by price band, and what to call when that is switched. */
  readonly priceBands: boolean;
  readonly onPriceBands: (split: boolean) => void;
  /**
   * Each year of weather's own run, for how much the figures vary. With one
   * year there is no spread, so no box plots are drawn.
   */
  readonly years?: readonly ScenarioResult[];
  /** The baseline's run in the same years, to compare spreads with; left out for the baseline itself. */
  readonly baselineYears?: readonly ScenarioResult[];
  /** Show how long the charts took to reach the screen. */
  readonly showTimings: boolean;
  /** Told how long the charts took to reach the screen, once they have. */
  readonly onDrawn?: (drawnMs: number) => void;
}

/**
 * The charts for one results tab: costs, emissions or electricity use, and how long they took to reach the screen. That
 * is timed apart from the simulation, so slow drawing cannot be mistaken for
 * a slow engine. It runs until two animation frames after the charts are
 * committed, by which time the browser has laid them out and painted.
 */
export function Charts({
  show,
  carbonAccounting,
  accounts,
  comparison,
  home,
  lifetime,
  lifecycle,
  manufacturing,
  onManufacturing,
  priceBands,
  onPriceBands,
  years = [],
  baselineYears,
  requestedAt,
  showTimings,
  onDrawn,
}: ChartsProps) {
  const [drawnMs, setDrawnMs] = useState<number>();
  // Read through a ref so a new callback each render does not restart the timing.
  const reportDrawn = useRef(onDrawn);
  useEffect(() => {
    reportDrawn.current = onDrawn;
  });
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const elapsed = performance.now() - requestedAt;
        setDrawnMs(elapsed);
        reportDrawn.current?.(elapsed);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [requestedAt]);
  // With one year of weather there is no range to show.
  const ranged = years.length > 1;
  // Opened on the baseline itself there is no comparison, and its own bar and box are named as the baseline.
  const name = comparison === undefined ? BASELINE_NAME : SYSTEM_NAME;
  const costRanges = ranged ? costSpread(years, baselineYears, name) : undefined;
  const carbonRanges = ranged ? carbonSpread(years, baselineYears, name) : undefined;
  /** Box plots of how a figure varies with the weather. */
  const yearToYear = (measure: "cost" | "carbon" | "electricity", intervals?: number) =>
    ranged && (
      <YearToYearChart
        measure={measure}
        years={years}
        baselineYears={baselineYears}
        name={name}
        intervals={intervals}
      />
    );

  return (
    <>
      {showTimings && (
        <p className="timings">
          Charts on screen in {drawnMs === undefined ? "…" : formatMs(drawnMs)}.
        </p>
      )}
      <div className="charts">
        {show === "costs" && (
          <>
            <CostChart
              accounts={accounts}
              home={home}
              priceBands={priceBands}
              onPriceBands={onPriceBands}
            />
            {(comparison !== undefined || home !== undefined) && (
              <ComparisonChart
                comparison={comparison}
                alone={home}
                measure="cost"
                ranges={costRanges}
                beside={(intervals) => yearToYear("cost", intervals)}
                below={
                  costRanges !== undefined && <SetupRangeNote rows={costRanges} measure="cost" />
                }
              />
            )}
            {lifetime !== undefined && (
              <PaybackChart lifetime={lifetime.costs} periodYears={lifetime.periodYears} />
            )}
          </>
        )}
        {show === "emissions" && carbonAccounting === "marginal" && (
          <>
            {comparison === undefined ? (
              <p className="note">
                Marginal accounting measures each setup's change from the baseline, so the baseline
                itself has nothing to show. Switch to Average to see what it emits.
              </p>
            ) : (
              <CarbonChangeChart accounts={accounts} comparison={comparison} />
            )}
            {lifecycle !== undefined && (
              <CarbonSavedChart
                lifecycle={lifecycle.carbon}
                periodYears={lifecycle.periodYears}
                manufacturing={manufacturing}
                onManufacturing={onManufacturing}
              />
            )}
          </>
        )}
        {show === "emissions" && carbonAccounting === "average" && (
          <>
            <CarbonChart accounts={accounts} home={home} />
            {(comparison !== undefined || home !== undefined) && (
              <ComparisonChart
                comparison={comparison}
                alone={home}
                measure="carbon"
                ranges={carbonRanges}
                beside={(intervals) => yearToYear("carbon", intervals)}
                below={
                  carbonRanges !== undefined && (
                    <SetupRangeNote rows={carbonRanges} measure="carbon" />
                  )
                }
              />
            )}
            {lifecycle !== undefined && (
              <EmissionsChart
                lifecycle={lifecycle.carbon}
                periodYears={lifecycle.periodYears}
                manufacturing={manufacturing}
                onManufacturing={onManufacturing}
              />
            )}
          </>
        )}
        {show === "self-sufficiency" && (
          <>
            <EnergyChart accounts={accounts} />
            <AnnualEnergyChart
              accounts={accounts}
              beside={(intervals) => yearToYear("electricity", intervals)}
              below={
                ranged && (
                  <ElectricityRangeNote
                    use={useSpread(years)}
                    generation={generationSpread(years)}
                  />
                )
              }
            />
          </>
        )}
      </div>
    </>
  );
}
