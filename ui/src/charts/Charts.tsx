import type { Accounts, BaselineComparison } from "@rtn/domain";
import { useEffect, useState } from "react";
import { formatMs } from "#src/format.ts";
import { CarbonChart } from "./CarbonChart.tsx";
import { ComparisonChart } from "./ComparisonChart.tsx";
import { CostChart } from "./CostChart.tsx";
import { EnergyChart } from "./EnergyChart.tsx";

interface ChartsProps {
  readonly accounts: Accounts;
  /** Whole-home comparison with a gas boiler and petrol car, when the run asked for one. */
  readonly comparison: BaselineComparison | undefined;
  /** performance.now() when these accounts were asked for: a run finished or a row was clicked. */
  readonly requestedAt: number;
}

/**
 * The whole-home comparison and the three monthly charts, and how long they took to reach the screen. That
 * is timed apart from the simulation, so slow drawing cannot be mistaken for
 * a slow engine. It runs until two animation frames after the charts are
 * committed, by which time the browser has laid them out and painted.
 */
export function Charts({ accounts, comparison, requestedAt }: ChartsProps) {
  const [drawnMs, setDrawnMs] = useState<number>();
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setDrawnMs(performance.now() - requestedAt));
    });
    return () => cancelAnimationFrame(frame);
  }, [requestedAt]);

  return (
    <>
      <p className="timings">
        Charts on screen in {drawnMs === undefined ? "…" : formatMs(drawnMs)}.
      </p>
      <div className="charts">
        {comparison !== undefined && <ComparisonChart comparison={comparison} />}
        <CostChart accounts={accounts} />
        <EnergyChart accounts={accounts} />
        <CarbonChart accounts={accounts} />
      </div>
    </>
  );
}
