import type { BatchResult, PoolResult, RunTimings } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { median, percentile, summariseBatch } from "#src/benchmark/statistics.ts";

/** Repeatable, unevenly spread test values. */
function values(count: number, offset: number): number[] {
  return Array.from(
    { length: count },
    (_, index) => Math.abs(Math.sin(index * 12.9898 + offset)) * 100,
  );
}

describe("percentile", () => {
  it("returns one of the values, with at least that share at or below it and fewer strictly below", () => {
    for (const count of [1, 2, 5, 20, 99]) {
      const sample = values(count, count);
      for (const share of [0.05, 0.25, 0.5, 0.95, 1]) {
        const found = percentile(sample, share);
        const needed = Math.max(1, Math.ceil(share * count));
        expect(sample).toContain(found);
        expect(sample.filter((value) => value <= found).length).toBeGreaterThanOrEqual(needed);
        expect(sample.filter((value) => value < found).length).toBeLessThan(needed);
      }
    }
  });

  it("is not a number for no values", () => {
    expect(median([])).toBeNaN();
  });
});

function outcome(timings: Partial<RunTimings>, overheadMs: number): PoolResult {
  const full: RunTimings = {
    inputMs: 0,
    inputCached: true,
    simulateMs: 0,
    accountingMs: 0,
    baselineMs: 0,
    totalMs: 0,
    runIndex: 1,
    ...timings,
  };
  return {
    result: {
      id: "x",
      accounts: { monthly: [], annual: {} as never },
      timings: full,
      calculations: 1000,
    },
    workerIndex: 0,
    roundTripMs: full.totalMs + overheadMs,
    overheadMs,
  };
}

describe("batch summary", () => {
  const results = [
    outcome({ runIndex: 0, inputCached: false, inputMs: 30, simulateMs: 20, totalMs: 55 }, 2),
    outcome({ runIndex: 0, inputCached: false, inputMs: 34, simulateMs: 22, totalMs: 60 }, 3),
    outcome({ runIndex: 1, simulateMs: 5, totalMs: 6 }, 1),
    outcome({ runIndex: 2, simulateMs: 4, totalMs: 5 }, 1),
  ];
  const batch: BatchResult = { results, wallMs: 80, runsPerSecond: 50 };
  const summary = summariseBatch("Test", "first", 2, 12, batch);

  it("passes the batch's own figures through", () => {
    expect(summary).toMatchObject({
      benchmark: "Test",
      pass: "first",
      poolSize: 2,
      runs: 4,
      startupMs: 12,
      wallMs: 80,
      runsPerSecond: 50,
    });
  });

  it("adds up every run's calculations and divides by the batch time", () => {
    expect(summary.calculations).toBe(4000);
    expect(summary.calculationsPerSecond).toBe(50_000);
  });

  it("times inputs only from runs that generated them", () => {
    expect(summary.input?.medianMs).toBe(median([30, 34]));
  });

  it("separates each worker's first run from later ones", () => {
    expect(summary.coldRunMs).toBe(median([55, 60]));
    expect(summary.warmRun?.medianMs).toBe(median([6, 5]));
  });

  it("has no input or cold-run figures when every run was cached and warm", () => {
    const warm = summariseBatch("Test", "repeat", 2, null, { ...batch, results: results.slice(2) });
    expect(warm.input).toBeNull();
    expect(warm.coldRunMs).toBeNull();
  });
});
