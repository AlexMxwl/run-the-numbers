import { WorkerPool } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { type BenchmarkProgress, runBenchmark } from "#src/benchmark/run-benchmark.ts";
import { SINGLE_REPEATS, combinationBatch, sweepSizes } from "#src/benchmark/scenarios.ts";
import { InThreadWorker } from "./in-thread-worker.ts";

function setup(poolSize: number, cores: number) {
  const workers: InThreadWorker[] = [];
  const progress: BenchmarkProgress[] = [];
  const options = {
    poolSize,
    cores,
    createPool: (size: number) =>
      new WorkerPool({
        size,
        createWorker: () => {
          const worker = new InThreadWorker();
          workers.push(worker);
          return worker;
        },
        now: () => performance.now(),
      }),
    onProgress: (update: BenchmarkProgress) => progress.push(update),
  };
  return { workers, progress, options };
}

describe("running a benchmark", () => {
  it("runs the single-run batch once, on one worker", async () => {
    const { workers, options } = setup(3, 4);
    const summaries = await runBenchmark("single", options);
    expect(summaries.map((summary) => [summary.pass, summary.poolSize, summary.runs])).toEqual([
      ["first", 1, SINGLE_REPEATS],
    ]);
    expect(workers).toHaveLength(1);
  });

  it("runs the combination batch twice on the chosen pool size, then stops the workers", async () => {
    const { workers, progress, options } = setup(3, 4);
    const summaries = await runBenchmark("combinations", options);
    const runs = combinationBatch().length;
    expect(summaries.map((summary) => [summary.pass, summary.poolSize, summary.runs])).toEqual([
      ["first", 3, runs],
      ["repeat", 3, runs],
    ]);
    expect(summaries[0]!.startupMs).not.toBeNull();
    expect(summaries[1]!.startupMs).toBeNull();
    expect(summaries[1]!.input).toBeNull(); // The repeat pass finds every year cached.
    expect(workers.every((worker) => worker.terminated)).toBe(true);
    expect(progress.at(-1)).toMatchObject({ done: runs, total: runs });
  });

  it("runs the battery sweep with one run per size", async () => {
    const { options } = setup(2, 4);
    const summaries = await runBenchmark("battery-sweep", options);
    expect(summaries.map((summary) => summary.runs)).toEqual([
      sweepSizes().length,
      sweepSizes().length,
    ]);
  });

  it("runs the scaling test on a new pool at every size up to the core count", async () => {
    const { workers, options } = setup(1, 2);
    const summaries = await runBenchmark("scaling", options);
    expect(summaries.map((summary) => [summary.pass, summary.poolSize])).toEqual([
      ["first", 1],
      ["repeat", 1],
      ["first", 2],
      ["repeat", 2],
    ]);
    expect(workers).toHaveLength(1 + 2);
  });
});
