/**
 * A setup run over several years of weather, and its average year. The
 * table and the charts show the average year; the years themselves are kept
 * so their spread can be shown too.
 */
import {
  type Accounts,
  type BaselineComparison,
  type FuelPrices,
  repriceComparison,
} from "@rtn/domain";
import type { ScenarioResult } from "@rtn/worker";
import type { RankingRun } from "./permutations.ts";

/** What the table and charts need from a run: its accounts and its comparison with the baseline. */
export interface YearFigures {
  readonly accounts: Accounts;
  readonly comparison?: BaselineComparison;
  /** Each year of weather's own run, when there were several. */
  readonly years?: readonly ScenarioResult[];
}

/** One setup over every year of weather it was run in. */
export interface YearsResult extends YearFigures {
  /** The average year: every total, monthly and annual, is the mean of the years'. */
  readonly accounts: Accounts;
  readonly comparison?: BaselineComparison;
  /** Each year's own run, in the order of their seeds. */
  readonly years: readonly ScenarioResult[];
}

/**
 * The mean of values that share one shape: numbers are averaged, and arrays
 * and objects are averaged entry by entry. Anything else, such as a null
 * fuel, is the same in every year and is taken from the first. One value is
 * returned as it is, so a single year reads exactly as its run.
 */
export function meanOf<T>(values: readonly T[]): T {
  if (values.length === 0) throw new Error("Cannot average no values.");
  if (values.length === 1) return values[0]!;
  return mean(values as readonly unknown[]) as T;
}

function mean(values: readonly unknown[]): unknown {
  const first = values[0];
  if (typeof first === "number") {
    let total = 0;
    for (const value of values) total += value as number;
    return total / values.length;
  }
  if (Array.isArray(first)) {
    return first.map((_, index) => mean(values.map((value) => (value as unknown[])[index])));
  }
  if (typeof first === "object" && first !== null) {
    return Object.fromEntries(
      Object.keys(first).map((key) => [
        key,
        mean(values.map((value) => (value as Record<string, unknown>)[key])),
      ]),
    );
  }
  return first;
}

/** One setup's average year from its runs, one per year of weather. */
export function averageYears(years: readonly ScenarioResult[]): YearsResult {
  const comparisons = years.flatMap((year) => (year.comparison ? [year.comparison] : []));
  return {
    accounts: meanOf(years.map((year) => year.accounts)),
    ...(comparisons.length === years.length && comparisons.length > 0
      ? { comparison: meanOf(comparisons) }
      : {}),
    years,
  };
}

/**
 * Group a batch's results by variant, each with its average year, in the
 * order the variants first appear. `results[i]` is the result of `runs[i]`.
 */
export function byVariant(
  runs: readonly RankingRun[],
  results: readonly ScenarioResult[],
): Map<string, YearsResult> {
  const grouped = new Map<string, ScenarioResult[]>();
  runs.forEach((run, index) => {
    const result = results[index];
    if (result === undefined) throw new Error(`Run ${run.scenario.id} has no result.`);
    const years = grouped.get(run.variant.id) ?? [];
    years[run.year] = result;
    grouped.set(run.variant.id, years);
  });
  return new Map([...grouped].map(([id, years]) => [id, averageYears(years)]));
}

/**
 * A setup's years with gas and petrol priced again at `prices`, its average
 * year included. Pricing is linear in the fuel burned, so the average of the
 * priced years is the priced average.
 */
export function repriceYears(result: YearsResult, prices: FuelPrices): YearsResult {
  return {
    ...result,
    ...(result.comparison && { comparison: repriceComparison(result.comparison, prices) }),
    years: result.years.map((year) =>
      year.comparison ? { ...year, comparison: repriceComparison(year.comparison, prices) } : year,
    ),
  };
}
