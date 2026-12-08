import { generateSyntheticConditions } from "@rtn/api";
import {
  type Conditions,
  type ControlStrategy,
  SelfConsumptionStrategy,
  TimeOfUseStrategy,
  account,
  compareWithBaseline,
  calculationCount,
  simulate,
} from "@rtn/domain";
import type { Scenario, ScenarioResult, StrategyName } from "./protocol.ts";

/** A clock in milliseconds, such as `performance.now`. */
export type Clock = () => number;

export interface RunOutput {
  readonly result: ScenarioResult;
  /** Buffers to transfer rather than copy when posting the result. */
  readonly transfer: ArrayBuffer[];
}

function createStrategy(name: StrategyName): ControlStrategy {
  switch (name) {
    case "self-consumption":
      return new SelfConsumptionStrategy();
    case "time-of-use":
      return new TimeOfUseStrategy();
  }
}

/**
 * Runs scenarios one at a time, timing each phase. It caches generated
 * conditions by request and generator settings, so a batch that shares one
 * year of weather, carbon and prices generates it once. One runner lives in
 * each worker; it has no worker APIs of its own, so it can be tested in Node.
 */
export class ScenarioRunner {
  private readonly cache = new Map<string, Conditions>();
  private readonly now: Clock;
  private runs = 0;

  constructor(now: Clock) {
    this.now = now;
  }

  run(scenario: Scenario): RunOutput {
    const start = this.now();

    const key = JSON.stringify([scenario.conditions, scenario.synthetic]);
    let conditions = this.cache.get(key);
    const inputCached = conditions !== undefined;
    if (!conditions) {
      conditions = generateSyntheticConditions(scenario.conditions, scenario.synthetic);
      this.cache.set(key, conditions);
    }
    const afterInput = this.now();

    const record = simulate(scenario.household, conditions, createStrategy(scenario.strategy));
    const afterSimulate = this.now();

    const accounts = account(record, conditions);
    const afterAccounting = this.now();

    const comparison = scenario.baseline
      ? compareWithBaseline(scenario.household, accounts.annual, scenario.baseline, conditions)
      : undefined;
    const end = this.now();

    const result: ScenarioResult = {
      id: scenario.id,
      accounts,
      calculations: calculationCount(conditions.steps),
      timings: {
        inputMs: afterInput - start,
        inputCached,
        simulateMs: afterSimulate - afterInput,
        accountingMs: afterAccounting - afterSimulate,
        baselineMs: end - afterAccounting,
        totalMs: end - start,
        runIndex: this.runs++,
      },
      ...(scenario.includeRecord ? { record } : {}),
      ...(comparison ? { comparison } : {}),
    };
    const transfer = scenario.includeRecord
      ? Object.values(record).map((series: Float32Array) => series.buffer as ArrayBuffer)
      : [];
    return { result, transfer };
  }

  /** Number of distinct years of conditions held in the cache. */
  get cachedConditions(): number {
    return this.cache.size;
  }
}
