/** Summaries of a batch's timings, for the benchmark table and the JSON download. */
import type { BatchResult, PoolResult } from "@rtn/worker";

/**
 * The value below which the given share of values fall, 0 to 1, by the
 * nearest-rank method: no interpolation, so it is always one of the values.
 */
export function percentile(values: readonly number[], share: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil(share * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1]!;
}

export const median = (values: readonly number[]): number => percentile(values, 0.5);

/** A median and a 95th percentile, milliseconds. */
export interface Spread {
  readonly medianMs: number;
  readonly p95Ms: number;
}

function spread(values: readonly number[]): Spread {
  return { medianMs: median(values), p95Ms: percentile(values, 0.95) };
}

export interface BatchSummary {
  readonly benchmark: string;
  /** "first" when the workers were new, "repeat" when they had run the batch already. */
  readonly pass: "first" | "repeat";
  readonly poolSize: number;
  readonly runs: number;
  /** Time for every worker to start, milliseconds. Only on a first pass. */
  readonly startupMs: number | null;
  /** From sending the first scenario to receiving the last result, milliseconds. */
  readonly wallMs: number;
  readonly runsPerSecond: number;
  /** Calculations the engine made across the batch: one per channel per step of every run. */
  readonly calculations: number;
  /** Calculations divided by the batch time. */
  readonly calculationsPerSecond: number;
  /** The engine loop alone. */
  readonly engine: Spread;
  /** Generating conditions, only for runs that did not find them cached. */
  readonly input: Spread | null;
  /** Monthly and annual totals. */
  readonly accounting: Spread;
  /** A whole run, as timed inside the worker. */
  readonly inWorker: Spread;
  /** Round trip as seen by the page, minus time inside the worker: crossing threads and waiting. */
  readonly overhead: Spread;
  /** Each worker's very first run, before the JIT has optimised the code, milliseconds inside the worker. */
  readonly coldRunMs: number | null;
  /** Runs that were not a worker's first, milliseconds inside the worker. */
  readonly warmRun: Spread | null;
}

export function summariseBatch(
  benchmark: string,
  pass: BatchSummary["pass"],
  poolSize: number,
  startupMs: number | null,
  batch: BatchResult,
): BatchSummary {
  const results: readonly PoolResult[] = batch.results;
  const timings = results.map((outcome) => outcome.result.timings);
  const generated = timings.filter((timing) => !timing.inputCached);
  const cold = timings.filter((timing) => timing.runIndex === 0);
  const warm = timings.filter((timing) => timing.runIndex > 0);
  const calculations = results.reduce((sum, outcome) => sum + outcome.result.calculations, 0);
  return {
    benchmark,
    pass,
    poolSize,
    runs: results.length,
    startupMs,
    wallMs: batch.wallMs,
    runsPerSecond: batch.runsPerSecond,
    calculations,
    calculationsPerSecond: batch.wallMs > 0 ? calculations / (batch.wallMs / 1000) : 0,
    engine: spread(timings.map((timing) => timing.simulateMs)),
    input: generated.length > 0 ? spread(generated.map((timing) => timing.inputMs)) : null,
    accounting: spread(timings.map((timing) => timing.accountingMs)),
    inWorker: spread(timings.map((timing) => timing.totalMs)),
    overhead: spread(results.map((outcome) => outcome.overheadMs)),
    coldRunMs: cold.length > 0 ? median(cold.map((timing) => timing.totalMs)) : null,
    warmRun: warm.length > 0 ? spread(warm.map((timing) => timing.totalMs)) : null,
  };
}
