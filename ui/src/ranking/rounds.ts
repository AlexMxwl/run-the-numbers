/**
 * A ranking run in rounds: every setup first, each battery at its smallest
 * size, then a round for each larger size that some setups are still worth
 * trying (see sizing.ts). These search rounds run on the first years of
 * weather only (the battery sizing's searchYears). A last round then runs the
 * rest of the years for the setups the table shows: each setup without a
 * battery, and each battery setup at its best-value and lowest-carbon sizes.
 * The runs themselves are left to the caller, so the same search runs on the
 * page's worker pool and in a test or profile in Node.
 */
import type { BatchResult, PoolResult } from "@rtn/worker";
import { batterySizes } from "#src/inputs/battery-sizes.ts";
import type { Inputs } from "#src/inputs/inputs.ts";
import {
  type RankingRun,
  type Variant,
  firstRound,
  hasBattery,
  rankingRuns,
  variants,
  weatherYearCount,
} from "./permutations.ts";
import {
  type RankedRow,
  againstBaseline,
  toRow,
  withFuelPrices,
  withLifetimeFigures,
} from "./ranking.ts";
import { nextSizes, sizeCurves } from "./sizing.ts";
import { type YearsResult, byVariant } from "./years.ts";

/** Runs one round, reporting how many of its runs are done so far through `onResult`. */
export type RunRound = (
  runs: readonly RankingRun[],
  onResult: (done: number) => void,
) => Promise<BatchResult>;

export interface RoundsResult {
  /**
   * The setups the table shows, in every year of weather, measured against
   * the baseline; costs not yet worked out.
   */
  readonly rows: RankedRow[];
  /** Each of those runs' average year, by variant id. */
  readonly results: Map<string, YearsResult>;
  /** Every size tried in the search, in its years of weather only; for the size charts. */
  readonly sizeRows: RankedRow[];
  /** Each size's average year in the search's years, by variant id. */
  readonly sizeResults: Map<string, YearsResult>;
  /** Every round's runs together, as if one batch. */
  readonly batch: BatchResult;
  /** Search rounds and the last round of every year, if it had any runs. */
  readonly rounds: number;
}

/** How many years of weather the size search runs: its own setting, up to the ranking's. */
export function searchYearCount(inputs: Inputs): number {
  return Math.min(
    weatherYearCount(inputs.weatherYears),
    weatherYearCount(inputs.batterySizing.searchYears),
  );
}

/**
 * The most runs a ranking can take, if no battery size is ruled out early:
 * every setup without a battery once and each with one at every size, in the
 * search's years; then, in the other years, every setup without a battery
 * and each with one at two sizes.
 */
export function mostRuns(inputs: Inputs): number {
  const all = variants(inputs.devices);
  const withBattery = all.filter(hasBattery).length;
  const sizes = batterySizes(inputs.batterySizing).length;
  const searched = searchYearCount(inputs);
  const rest = weatherYearCount(inputs.weatherYears) - searched;
  return (
    (all.length - withBattery + withBattery * sizes) * searched +
    (all.length - withBattery + withBattery * Math.min(2, sizes)) * rest
  );
}

/** Rows measured against the baseline, one per variant, from the runs of its first year. */
function rowsOf(runs: readonly RankingRun[], results: Map<string, YearsResult>): RankedRow[] {
  return againstBaseline(
    runs
      .filter(({ year }) => year === 0)
      .map(({ variant }) => toRow(variant, results.get(variant.id)!)),
  );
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
  const searched = searchYearCount(inputs);
  const rest = weatherYearCount(inputs.weatherYears) - searched;
  const search = { ...inputs, weatherYears: searched };
  let most = mostRuns(inputs);
  const runs: RankingRun[] = [];
  const finished: PoolResult[] = [];
  let wallMs = 0;
  let rounds = 0;
  let results = new Map<string, YearsResult>();
  let rows: RankedRow[] = [];
  const run = async (round: readonly RankingRun[]) => {
    const before = finished.length;
    const batch = await runRound(round, (done) => onProgress(before + done, most));
    runs.push(...round);
    finished.push(...batch.results);
    wallMs += batch.wallMs;
    rounds++;
  };
  let round = rankingRuns(search, firstRound(inputs));
  // Each setup's best sizes for the rows as they stand; the search ends when none are still growing.
  let costed: RankedRow[] = [];
  while (round.length > 0) {
    await run(round);
    results = byVariant(
      runs,
      finished.map(({ result }) => result),
    );
    rows = rowsOf(runs, results);
    // Priced and costed as the ranking panel will show them, to judge each size the same way.
    costed = withLifetimeFigures(withFuelPrices(rows, results, inputs.fossil.prices).rows, inputs);
    const next = nextSizes(costed, inputs);
    const shownLater =
      rest *
      (rows.filter((row) => !hasBattery(row.variant)).length + 2 * sizeCurves(costed, inputs).size);
    most = finished.length + remainingRuns(inputs, next) * searched + shownLater;
    onProgress(finished.length, most);
    // Backwards every other round, so each round starts on the years the workers still hold.
    round = rankingRuns(search, next, rounds % 2 === 1);
  }
  // The shown setups' search years count towards their every year; the rest of the years run now.
  const shown = new Set(shownVariants(costed, inputs).map(({ id }) => id));
  const last = rankingRuns(
    inputs,
    [...new Map(runs.map(({ variant }) => [variant.id, variant])).values()].filter(({ id }) =>
      shown.has(id),
    ),
  ).filter(({ year }) => year >= searched);
  most = finished.length + last.length;
  onProgress(finished.length, most);
  if (last.length > 0) await run(last);
  const kept = runs.flatMap((entry, index) =>
    shown.has(entry.variant.id) ? [{ entry, result: finished[index]!.result }] : [],
  );
  const fullRuns = kept.map(({ entry }) => entry);
  const full = byVariant(
    fullRuns,
    kept.map(({ result }) => result),
  );
  return {
    rows: rowsOf(fullRuns, full),
    results: full,
    sizeRows: rows,
    sizeResults: results,
    batch: {
      results: finished,
      wallMs,
      runsPerSecond: wallMs > 0 ? (finished.length * 1000) / wallMs : Number.POSITIVE_INFINITY,
    },
    rounds,
  };
}

/** The setups the table shows: each without a battery, and each with one at its best sizes. */
function shownVariants(costed: readonly RankedRow[], inputs: Inputs): Variant[] {
  const shown = costed.filter((row) => !hasBattery(row.variant)).map((row) => row.variant);
  for (const { bestForCost, bestForCarbon } of sizeCurves(costed, inputs).values()) {
    shown.push(bestForCost.row.variant);
    if (bestForCarbon.kWh !== bestForCost.kWh) shown.push(bestForCarbon.row.variant);
  }
  return shown;
}

/** Runs each setup in the next round could still take, its size and every larger one, a year each. */
function remainingRuns(inputs: Inputs, next: readonly Variant[]): number {
  const sizes = batterySizes(inputs.batterySizing);
  return next.reduce(
    (total, variant) => total + sizes.length - sizes.indexOf(variant.batteryKWh!),
    0,
  );
}
