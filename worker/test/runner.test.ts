import { DEFAULT_REQUEST, generateSyntheticConditions } from "@rtn/api";
import {
  CHANNELS,
  DEFAULT_EV,
  DEFAULT_FOSSIL,
  DEFAULT_HEATING,
  TimeOfUseStrategy,
  defaultHousehold,
  runScenario,
} from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import type { Scenario } from "#src/protocol.ts";
import { ScenarioRunner } from "#src/runner.ts";

const ALL_DEVICES = { solar: true, battery: true, heatPump: true, ev: true };

function scenario(overrides: Partial<Scenario> = {}): Scenario {
  return {
    id: "a",
    household: defaultHousehold(ALL_DEVICES),
    strategy: "time-of-use",
    conditions: { ...DEFAULT_REQUEST, tariff: "time-of-use" },
    synthetic: { seed: 1 },
    ...overrides,
  };
}

describe("scenario runner", () => {
  it("gives the same totals as running the domain directly", () => {
    const runner = new ScenarioRunner(() => performance.now());
    const { result } = runner.run(scenario());
    const conditions = generateSyntheticConditions(
      { ...DEFAULT_REQUEST, tariff: "time-of-use" },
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
      building: DEFAULT_HEATING.building,
      hotWater: DEFAULT_HEATING.hotWater,
      weekdayKm: DEFAULT_EV.weekdayKm,
      fossil: DEFAULT_FOSSIL,
    };
    const { result } = runner.run(scenario({ baseline }));
    expect(result.comparison?.system.totalCostPence).toBeGreaterThan(0);
    expect(result.comparison?.baseline.gas).not.toBeNull();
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
});
