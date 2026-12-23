import {
  DEFAULT_REQUEST,
  generateSyntheticConditions,
  BUNDLED_DEFAULTS,
  defaultHousehold,
} from "@rtn/api";
import { CHANNELS, TimeOfUseStrategy, runScenario } from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import type { Scenario } from "#src/protocol.ts";
import { CONDITIONS_CACHE_SIZE, ScenarioRunner } from "#src/runner.ts";

const ALL_DEVICES = { solar: true, battery: true, heatPump: true, ev: true };

function scenario(overrides: Partial<Scenario> = {}): Scenario {
  return {
    id: "a",
    household: defaultHousehold(ALL_DEVICES),
    strategy: "time-of-use",
    conditions: { ...DEFAULT_REQUEST, tariff: "heat-pump" },
    synthetic: { seed: 1 },
    ...overrides,
  };
}

describe("scenario runner", () => {
  it("gives the same totals as running the domain directly", () => {
    const runner = new ScenarioRunner(() => performance.now());
    const { result } = runner.run(scenario());
    const conditions = generateSyntheticConditions(
      { ...DEFAULT_REQUEST, tariff: "heat-pump" },
      { seed: 1 },
    );
    const direct = runScenario(defaultHousehold(ALL_DEVICES), conditions, new TimeOfUseStrategy());
    expect(result.accounts).toEqual(direct.accounts);
    expect(result.id).toBe("a");
    expect(result.calculations).toBe(conditions.steps * CHANNELS.length);
  });

  it("generates each year of conditions once, keyed by request and generator settings", () => {
    const runner = new ScenarioRunner(() => performance.now());
    expect(runner.run(scenario()).result.timings.inputCached).toBe(false);
    expect(runner.run(scenario({ strategy: "self-consumption" })).result.timings.inputCached).toBe(
      true,
    );
    expect(runner.run(scenario({ synthetic: { seed: 2 } })).result.timings.inputCached).toBe(false);
    const flat = { ...DEFAULT_REQUEST, tariff: "flat" as const };
    expect(runner.run(scenario({ conditions: flat })).result.timings.inputCached).toBe(false);
    expect(runner.cachedConditions).toBe(3);
  });

  it("generates each year's weather once for all its tariffs, with the same results", () => {
    const runner = new ScenarioRunner(() => performance.now());
    for (const tariff of ["flat", "heat-pump", "dynamic"] as const) {
      const conditions = { ...DEFAULT_REQUEST, tariff };
      const { result } = runner.run(scenario({ conditions }));
      const direct = runScenario(
        defaultHousehold(ALL_DEVICES),
        generateSyntheticConditions(conditions, { seed: 1 }),
        new TimeOfUseStrategy(),
      );
      expect(result.accounts).toEqual(direct.accounts);
    }
    expect(runner.cachedConditions).toBe(3);
    expect(runner.cachedYears).toBe(1);
  });

  it("lets the least recently used year of conditions go once the cache is full", () => {
    const runner = new ScenarioRunner(() => performance.now());
    const household = defaultHousehold({
      solar: false,
      battery: false,
      heatPump: false,
      ev: false,
    });
    const run = (seed: number) =>
      runner.run(scenario({ household, synthetic: { seed } })).result.timings.inputCached;
    for (let seed = 0; seed < CONDITIONS_CACHE_SIZE; seed++) run(seed);
    expect(run(0)).toBe(true); // Seed 0 is now the most recently used, so seed 1 is the oldest.
    expect(run(CONDITIONS_CACHE_SIZE)).toBe(false);
    expect(runner.cachedConditions).toBe(CONDITIONS_CACHE_SIZE);
    expect(run(0)).toBe(true);
    expect(run(1)).toBe(false);
  });

  it("times each phase, and the phases add up to the total", () => {
    // A fake clock that ticks 1 ms per reading, so every phase has a known length.
    let time = 0;
    const runner = new ScenarioRunner(() => time++);
    const { timings } = runner.run(scenario()).result;
    expect(timings.inputMs).toBe(1);
    expect(timings.simulateMs).toBe(1);
    expect(timings.accountingMs).toBe(1);
    expect(timings.baselineMs).toBe(1);
    expect(timings.totalMs).toBe(
      timings.inputMs + timings.simulateMs + timings.accountingMs + timings.baselineMs,
    );
  });

  it("compares with the fossil-fuel baseline only when asked", () => {
    const runner = new ScenarioRunner(() => performance.now());
    expect(runner.run(scenario()).result.comparison).toBeUndefined();
    const baseline = {
      building: BUNDLED_DEFAULTS.heating.building,
      hotWater: BUNDLED_DEFAULTS.heating.hotWater,
      weekdayKm: BUNDLED_DEFAULTS.ev.weekdayKm,
      fossil: BUNDLED_DEFAULTS.fossil,
    };
    const { result } = runner.run(scenario({ baseline }));
    expect(result.comparison?.system.totalCostPence).toBeGreaterThan(0);
    expect(result.comparison?.baseline.gas).not.toBeNull();
  });

  it("works out the baseline once per year of conditions, and the shared one gives the same comparison", () => {
    const baseline = {
      building: BUNDLED_DEFAULTS.heating.building,
      hotWater: BUNDLED_DEFAULTS.heating.hotWater,
      weekdayKm: BUNDLED_DEFAULTS.ev.weekdayKm,
      fossil: BUNDLED_DEFAULTS.fossil,
    };
    const none = defaultHousehold({ solar: false, battery: false, heatPump: false, ev: false });
    const runner = new ScenarioRunner(() => performance.now());
    const run = (overrides: Partial<Scenario>) =>
      runner.run(scenario({ baseline, ...overrides })).result;

    expect(run({}).timings.baselineCached).toBe(false);
    const shared = run({ household: none });
    expect(shared.timings.baselineCached).toBe(true);
    // Another year of weather, or other driving, needs its own.
    expect(run({ synthetic: { seed: 2 } }).timings.baselineCached).toBe(false);
    expect(run({ baseline: { ...baseline, drives: false } }).timings.baselineCached).toBe(false);
    // The gas supply's fate changes only the system's side, not the baseline.
    expect(run({ baseline: { ...baseline, disconnectGas: true } }).timings.baselineCached).toBe(
      true,
    );

    const fresh = new ScenarioRunner(() => performance.now()).run(
      scenario({ baseline, household: none }),
    ).result;
    expect(fresh.timings.baselineCached).toBe(false);
    expect(shared.comparison).toEqual(fresh.comparison);
  });

  it("counts runs, so the first, cold run can be told apart", () => {
    const runner = new ScenarioRunner(() => performance.now());
    const indexes = [0, 1, 2].map(() => runner.run(scenario()).result.timings.runIndex);
    expect(indexes).toEqual([0, 1, 2]);
  });

  it("returns the half-hourly record, ready to transfer, only when asked", () => {
    const runner = new ScenarioRunner(() => performance.now());
    const without = runner.run(scenario());
    expect(without.result.record).toBeUndefined();
    expect(without.transfer).toEqual([]);

    const withRecord = runner.run(scenario({ includeRecord: true }));
    expect(Object.keys(withRecord.result.record!)).toEqual([...CHANNELS]);
    expect(withRecord.transfer.length).toBe(CHANNELS.length);
  });

  it("gives the same totals when it reuses its record after a different household", () => {
    const none = { solar: false, battery: false, heatPump: false, ev: false };
    const small = scenario({ household: defaultHousehold(none), strategy: "self-consumption" });
    const fresh = new ScenarioRunner(() => performance.now()).run(small).result.accounts;

    const reused = new ScenarioRunner(() => performance.now());
    reused.run(scenario());
    expect(reused.run(small).result.accounts).toEqual(fresh);
  });

  it("does not hand over its reusable record when a run sends its record back", () => {
    const runner = new ScenarioRunner(() => performance.now());
    const first = runner.run(scenario({ includeRecord: true })).result.record!;
    const second = runner.run(scenario({ includeRecord: true })).result.record!;
    expect(second.gridImportKWh).not.toBe(first.gridImportKWh);
  });
});
