import type { Accounts, BaselineComparison, LifetimeCosts, WholeHomeTotals } from "@rtn/domain";
import type { ScenarioResult } from "@rtn/worker";
import { useEffect, useRef, useState } from "react";
import { formatMs } from "#src/format.ts";
import { CarbonChart } from "./CarbonChart.tsx";
import { ComparisonChart } from "./ComparisonChart.tsx";
import { CostChart } from "./CostChart.tsx";
import { EnergyChart } from "./EnergyChart.tsx";
import { PaybackChart } from "./PaybackChart.tsx";
import { YearToYearChart } from "./YearToYearChart.tsx";

/** Which charts to show: the ones that go with the results tab that is open. */
export type ChartSet = "costs" | "emissions" | "self-sufficiency";

interface ChartsProps {
  readonly show: ChartSet;
  readonly accounts: Accounts;
  /** Whole-home comparison with the baseline (a gas boiler and petrol car), when the run asked for one. */
  readonly comparison: BaselineComparison | undefined;
  /** Every fuel this setup uses, for the cost and carbon charts. Given even where the comparison is not shown. */
  readonly home: WholeHomeTotals | undefined;
  /** performance.now() when these accounts were asked for: a run finished or a row was clicked. */
  readonly requestedAt: number;
  /** What the setup costs and saves over the years compared, when there is anything to show. */
  readonly lifetime?: { readonly costs: LifetimeCosts; readonly periodYears: number };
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
  accounts,
  comparison,
  home,
  lifetime,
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
  const yearToYear = (measure: "cost" | "carbon" | "electricity") =>
    years.length > 1 && (
      <YearToYearChart measure={measure} years={years} baselineYears={baselineYears} />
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
            <CostChart accounts={accounts} home={home} />
            {/* The year-to-year spread sits beside the year it averages, or alone for the baseline. */}
            {comparison === undefined ? (
              yearToYear("cost")
            ) : (
              <ComparisonChart comparison={comparison} measure="cost" beside={yearToYear("cost")} />
            )}
            {lifetime !== undefined && (
              <PaybackChart lifetime={lifetime.costs} periodYears={lifetime.periodYears} />
            )}
          </>
        )}
        {show === "emissions" && (
          <>
            <CarbonChart accounts={accounts} home={home} />
            {comparison === undefined ? (
              yearToYear("carbon")
            ) : (
              <ComparisonChart
                comparison={comparison}
                measure="carbon"
                beside={yearToYear("carbon")}
              />
            )}
          </>
        )}
        {show === "self-sufficiency" && (
          <>
            <EnergyChart accounts={accounts} />
            {yearToYear("electricity")}
          </>
        )}
      </div>
    </>
  );
}
