/**
 * A ranking run in rounds: every setup first, each battery at its smallest
 * size, then a round for each larger size that some setups are still worth
 * trying (see sizing.ts). The runs themselves are left to the caller, so the
 * same search runs on the page's worker pool and in a test or profile in Node.
 */
import type { BatchResult, PoolResult } from "@rtn/worker";
import { batterySizes } from "#src/inputs/battery-sizes.ts";
import type { Inputs } from "#src/inputs/inputs.ts";
import {
  type RankingRun,
  type Variant,
  firstRound,
  mostRuns,
  rankingRuns,
  weatherYearCount,
} from "./permutations.ts";
import {
  type RankedRow,
  againstBaseline,
  toRow,
  withFuelPrices,
  withLifetimeFigures,
} from "./ranking.ts";
import { nextSizes } from "./sizing.ts";
import { type YearsResult, byVariant } from "./years.ts";

/** Runs one round, reporting how many of its runs are done so far through `onResult`. */
export type RunRound = (
  runs: readonly RankingRun[],
  onResult: (done: number) => void,
) => Promise<BatchResult>;

export interface RoundsResult {
  /** Every size tried, measured against the baseline; costs not yet worked out. */
  readonly rows: RankedRow[];
  /** Each run's average year, by variant id. */
  readonly results: Map<string, YearsResult>;
  /** Every round's runs together, as if one batch. */
  readonly batch: BatchResult;
  readonly rounds: number;
}

/**
 * Run a ranking round by round. `onProgress` hears the runs done and the
 * most there can be: battery sizes ruled out on the way take the most down.
 */
export async function rankInRounds(
  inputs: Inputs,
  runRound: RunRound,
  onProgress: (done: number, most: number) => void = () => {},
): Promise<RoundsResult> {
  const years = weatherYearCount(inputs.weatherYears);
  let most = mostRuns(inputs);
  const runs: RankingRun[] = [];
  const finished: PoolResult[] = [];
  let wallMs = 0;
  let rounds = 0;
  let results = new Map<string, YearsResult>();
  let rows: RankedRow[] = [];
  let round = rankingRuns(inputs, firstRound(inputs));
  while (round.length > 0) {
    const before = finished.length;
    const batch = await runRound(round, (done) => onProgress(before + done, most));
    runs.push(...round);
    finished.push(...batch.results);
    wallMs += batch.wallMs;
    rounds++;
    results = byVariant(
      runs,
      finished.map(({ result }) => result),
    );
    rows = againstBaseline(
      runs
        .filter(({ year }) => year === 0)
        .map(({ variant }) => toRow(variant, results.get(variant.id)!)),
    );
    // Priced and costed as the ranking panel will show them, to judge each size the same way.
    const priced = withFuelPrices(rows, results, inputs.fossil.prices).rows;
    const next = nextSizes(withLifetimeFigures(priced, inputs), inputs);
    most = finished.length + remainingRuns(inputs, next) * years;
    onProgress(finished.length, most);
    // Backwards every other round, so each round starts on the years the workers still hold.
    round = rankingRuns(inputs, next, rounds % 2 === 1);
  }
  return {
    rows,
    results,
    batch: {
      results: finished,
      wallMs,
      runsPerSecond: wallMs > 0 ? (finished.length * 1000) / wallMs : Number.POSITIVE_INFINITY,
    },
    rounds,
  };
}

/** Runs each setup in the next round could still take, its size and every larger one, a year each. */
function remainingRuns(inputs: Inputs, next: readonly Variant[]): number {
  const sizes = batterySizes(inputs.batterySizing);
  return next.reduce(
    (total, variant) => total + sizes.length - sizes.indexOf(variant.batteryKWh!),
    0,
  );
}
