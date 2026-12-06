import { describe, expect, it } from "vite-plus/test";
import {
  BENCHMARKS,
  type BenchmarkName,
  SINGLE_REPEATS,
  SWEEP_LARGEST_KWH,
  SWEEP_STEP_KWH,
  batterySweepBatch,
  combinationBatch,
  scalingPoolSizes,
  singleRunBatch,
  sweepSizes,
} from "#src/benchmark/scenarios.ts";

const uniqueIds = (scenarios: { id: string }[]) =>
  new Set(scenarios.map((scenario) => scenario.id)).size;

describe("benchmark list", () => {
  it("describes every benchmark exactly once", () => {
    const names: BenchmarkName[] = ["single", "combinations", "battery-sweep", "scaling"];
    expect(BENCHMARKS.map((benchmark) => benchmark.name).sort()).toEqual([...names].sort());
  });
});

describe("single-run batch", () => {
  it("repeats one scenario, with a different id each time", () => {
    const batch = singleRunBatch();
    expect(batch).toHaveLength(SINGLE_REPEATS);
    expect(uniqueIds(batch)).toBe(SINGLE_REPEATS);
    for (const scenario of batch) {
      expect({ ...scenario, id: "" }).toEqual({ ...batch[0]!, id: "" });
    }
  });
});

describe("combination batch", () => {
  it("runs every device combination on every tariff and strategy exactly once", () => {
    const batch = combinationBatch();
    const keys = batch.map((scenario) =>
      JSON.stringify([
        scenario.household.solar !== null,
        scenario.household.battery !== null,
        scenario.household.heating !== null,
        scenario.household.ev !== null,
        scenario.conditions.tariff,
        scenario.strategy,
      ]),
    );
    expect(new Set(keys).size).toBe(batch.length);
    expect(batch).toHaveLength(15 * 3 * 2);
    expect(uniqueIds(batch)).toBe(batch.length);
  });
});

describe("battery sweep", () => {
  it("steps evenly from no battery to the largest size", () => {
    const sizes = sweepSizes();
    expect(sizes[0]).toBe(0);
    expect(sizes.at(-1)).toBe(SWEEP_LARGEST_KWH);
    expect(sizes).toHaveLength(SWEEP_LARGEST_KWH / SWEEP_STEP_KWH + 1);
    sizes
      .slice(1)
      .forEach((size, index) => expect(size - sizes[index]!).toBeCloseTo(SWEEP_STEP_KWH, 9));
  });

  it("changes only the battery's capacity between runs", () => {
    const batch = batterySweepBatch();
    expect(batch.map((scenario) => scenario.household.battery?.capacityKWh)).toEqual(sweepSizes());
    expect(uniqueIds(batch)).toBe(batch.length);
    const withoutCapacity = (scenario: (typeof batch)[number]) => ({
      ...scenario,
      id: "",
      household: {
        ...scenario.household,
        battery: { ...scenario.household.battery!, capacityKWh: 0 },
      },
    });
    for (const scenario of batch)
      expect(withoutCapacity(scenario)).toEqual(withoutCapacity(batch[0]!));
  });
});

describe("scaling pool sizes", () => {
  it("counts from one worker up to the number of cores, and always tries one", () => {
    for (const cores of [1, 2, 3, 8, 16]) {
      expect(scalingPoolSizes(cores)).toEqual(
        Array.from({ length: cores }, (_, index) => index + 1),
      );
    }
    expect(scalingPoolSizes(0)).toEqual([1]);
  });
});
