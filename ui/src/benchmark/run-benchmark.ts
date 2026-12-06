/**
 * Runs one benchmark on fresh worker pools and summarises each pass. Fresh
 * pools mean every benchmark starts cold, so results do not depend on what
 * ran before.
 */
import type { Scenario, WorkerPool } from "@rtn/worker";
import {
  type BenchmarkName,
  batterySweepBatch,
  combinationBatch,
  scalingPoolSizes,
  singleRunBatch,
} from "./scenarios.ts";
import { type BatchSummary, summariseBatch } from "./statistics.ts";

export interface BenchmarkProgress {
  /** What is running, in words. */
  readonly label: string;
  readonly done: number;
  readonly total: number;
}

export interface BenchmarkOptions {
  /** Workers for the combination batch and the battery sweep. */
  readonly poolSize: number;
  /** CPU cores reported by the browser: the largest pool the scaling test tries. */
  readonly cores: number;
  readonly createPool: (size: number) => WorkerPool;
  readonly onProgress?: (progress: BenchmarkProgress) => void;
}

/**
 * Run a batch on a new pool: a first pass on new workers, then, if asked,
 * a repeat pass on the same workers, now warm and with their inputs cached.
 */
async function runOnNewPool(
  benchmark: string,
  scenarios: readonly Scenario[],
  size: number,
  repeat: boolean,
  options: BenchmarkOptions,
): Promise<BatchSummary[]> {
  const pool = options.createPool(size);
  const workers = `${size} worker${size === 1 ? "" : "s"}`;
  try {
    const startupMs = await pool.ready();
    const passes: BatchSummary[] = [];
    for (const pass of repeat ? (["first", "repeat"] as const) : (["first"] as const)) {
      const label = `${benchmark}, ${workers}, ${pass} pass`;
      options.onProgress?.({ label, done: 0, total: scenarios.length });
      const batch = await pool.run(scenarios, {
        onResult: (_, done, total) => options.onProgress?.({ label, done, total }),
      });
      passes.push(
        summariseBatch(benchmark, pass, size, pass === "first" ? startupMs : null, batch),
      );
    }
    return passes;
  } finally {
    pool.terminate();
  }
}

export async function runBenchmark(
  name: BenchmarkName,
  options: BenchmarkOptions,
): Promise<BatchSummary[]> {
  switch (name) {
    case "single":
      return runOnNewPool("Single run", singleRunBatch(), 1, false, options);
    case "combinations":
      return runOnNewPool("Combinations", combinationBatch(), options.poolSize, true, options);
    case "battery-sweep":
      return runOnNewPool("Battery sweep", batterySweepBatch(), options.poolSize, true, options);
    case "scaling": {
      const summaries: BatchSummary[] = [];
      const scenarios = combinationBatch();
      for (const size of scalingPoolSizes(options.cores)) {
        summaries.push(...(await runOnNewPool("Scaling", scenarios, size, true, options)));
      }
      return summaries;
    }
  }
}
