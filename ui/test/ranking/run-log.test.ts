import type { BatchResult, PoolResult } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { describeOffered, logEntry } from "#src/ranking/run-log.ts";

function result(simulateMs: number, totalMs: number, runIndex: number): PoolResult {
  return {
    result: {
      calculations: 402_960,
      timings: { simulateMs, totalMs, runIndex },
    } as PoolResult["result"],
    workerIndex: 0,
    roundTripMs: totalMs,
    overheadMs: 0,
  };
}

describe("the run log", () => {
  it("names the devices on offer", () => {
    expect(describeOffered({ solar: true, battery: false, heatPump: true, ev: true })).toBe(
      "Solar, heat pump, EV",
    );
    expect(describeOffered({ solar: false, battery: false, heatPump: false, ev: false })).toBe(
      "None",
    );
  });

  it("summarises a batch: totals, means and cold runs", () => {
    const batch: BatchResult = {
      results: [result(10, 20, 0), result(6, 12, 1), result(8, 16, 0)],
      wallMs: 30,
      runsPerSecond: 100,
    };
    const startedAt = new Date(2026, 11, 9, 22, 30);
    const devices = { solar: true, battery: true, heatPump: false, ev: false };
    expect(logEntry(2, startedAt, devices, 3, batch, "0.6.0", 3)).toEqual({
      number: 2,
      startedAt,
      devices: "Solar, battery",
      release: "0.6.0",
      weatherYears: 3,
      runs: 3,
      rounds: 1,
      calculations: 3 * 402_960,
      workers: 3,
      wallMs: 30,
      runsPerSecond: 100,
      meanEngineMs: 8,
      meanWorkerMs: 16,
      coldRuns: 2,
    });
  });
});
