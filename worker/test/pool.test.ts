import { DEFAULT_REQUEST } from "@rtn/api";
import { defaultHousehold } from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import { type PoolResult, WorkerPool } from "#src/pool.ts";
import type { Scenario } from "#src/protocol.ts";
import { FakeWorker } from "./fake-worker.ts";

const ALL_DEVICES = { solar: true, battery: true, heatPump: true, ev: true };

function scenarios(count: number): Scenario[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `scenario-${index}`,
    household: defaultHousehold(ALL_DEVICES),
    strategy: index % 2 === 0 ? "self-consumption" : "time-of-use",
    conditions: DEFAULT_REQUEST,
    synthetic: { seed: 1 },
  }));
}

function createPool(size: number, workers: FakeWorker[] = []): WorkerPool {
  return new WorkerPool({
    size,
    createWorker: () => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    },
    now: () => performance.now(),
  });
}

describe("worker pool", () => {
  it("needs at least one worker", () => {
    expect(() => createPool(0)).toThrow(/at least one worker/);
  });

  it("reports how long the workers took to start", async () => {
    const pool = createPool(2);
    expect(await pool.ready()).toBeGreaterThanOrEqual(0);
  });

  it("returns one result per scenario, in the order given, sharing them between all workers", async () => {
    const workers: FakeWorker[] = [];
    const pool = createPool(3, workers);
    const batch = scenarios(9);
    const { results, wallMs, runsPerSecond } = await pool.run(batch);

    expect(results.map((entry) => entry.result.id)).toEqual(batch.map((item) => item.id));
    expect(new Set(results.map((entry) => entry.workerIndex))).toEqual(new Set([0, 1, 2]));
    expect(
      workers.map((worker) => worker.received).reduce((total, count) => total + count, 0),
    ).toBe(9);
    expect(wallMs).toBeGreaterThan(0);
    expect(runsPerSecond).toBeCloseTo((9 * 1000) / wallMs, 6);
  });

  it("gives the same totals whichever worker runs a scenario", async () => {
    const pool = createPool(4);
    const batch = scenarios(8).map((item) => ({ ...item, strategy: "time-of-use" as const }));
    const { results } = await pool.run(batch);
    for (const entry of results) expect(entry.result.accounts).toEqual(results[0]!.result.accounts);
  });

  it("reports progress as each run finishes", async () => {
    const pool = createPool(2);
    const progress: number[] = [];
    await pool.run(scenarios(5), {
      onResult: (_result, done, total) => progress.push(done / total),
    });
    expect(progress).toEqual([0.2, 0.4, 0.6, 0.8, 1]);
  });

  it("measures the overhead of crossing threads as round trip minus worker time", async () => {
    const pool = createPool(1);
    const { results } = await pool.run(scenarios(2));
    for (const entry of results as PoolResult[]) {
      expect(entry.overheadMs).toBeCloseTo(entry.roundTripMs - entry.result.timings.totalMs, 9);
      expect(entry.overheadMs).toBeGreaterThanOrEqual(0);
    }
  });

  it("reuses its workers across batches, so later batches find their inputs cached", async () => {
    const pool = createPool(1);
    const first = await pool.run(scenarios(1));
    const second = await pool.run(scenarios(1));
    expect(first.results[0]!.result.timings.inputCached).toBe(false);
    expect(second.results[0]!.result.timings.inputCached).toBe(true);
  });

  it("runs one batch at a time", async () => {
    const pool = createPool(1);
    const running = pool.run(scenarios(1));
    await expect(pool.run(scenarios(1))).rejects.toThrow(/already running/);
    await running;
  });

  it("fails the batch when a scenario fails", async () => {
    const pool = createPool(2);
    const broken: Scenario = {
      ...scenarios(1)[0]!,
      id: "broken",
      // A DC-coupled battery with no solar panels is refused by the engine.
      household: defaultHousehold({ ...ALL_DEVICES, solar: false }, "dc"),
    };
    await expect(pool.run([broken])).rejects.toThrow(/broken failed/);
  });

  it("stops every worker when terminated", () => {
    const workers: FakeWorker[] = [];
    createPool(3, workers).terminate();
    expect(workers.every((worker) => worker.terminated)).toBe(true);
  });
});
