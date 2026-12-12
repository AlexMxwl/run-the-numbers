import { generateSyntheticConditions } from "@rtn/api";
import {
  type Conditions,
  type ControlStrategy,
  type FossilBaseline,
  type SimulationRecord,
  SelfConsumptionStrategy,
  TimeOfUseStrategy,
  account,
  baselineInputs,
  compareWithBaseline,
  calculationCount,
  createRecord,
  fossilBaseline,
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
 * Years of conditions a runner keeps: three tariffs in each of three years of
 * weather. A batch over many years runs a year at a time, so older years are
 * not needed again; letting them go keeps memory flat however many are run.
 */
export const CONDITIONS_CACHE_SIZE = 9;

/** A year of conditions, and the fossil-fuel baselines worked out on it so far. */
interface CachedYear {
  readonly conditions: Conditions;
  /** By baselineInputs: setups of the same home share one. */
  readonly baselines: Map<string, FossilBaseline>;
}

/**
 * Runs scenarios one at a time, timing each phase. It caches generated
 * conditions by request and generator settings, so a batch that shares one
 * year of weather, carbon and prices generates it once. With each year it
 * keeps the fossil-fuel baseline, which is the same for every setup of the
 * same home, so that too is worked out once per year in each worker rather
 * than once per setup. The least recently used years are let go beyond
 * CONDITIONS_CACHE_SIZE. It also keeps one record for each length of year
 * and simulates into it, so a run that sends back only totals allocates no
 * new half-hourly arrays: about 1.6 MB a run that would otherwise be left for
 * the garbage collector. A run that sends its record back gets a new one,
 * because transferring it hands it over. One runner lives in each worker; it has no worker
 * APIs of its own, so it can be tested in Node.
 */
export class ScenarioRunner {
  private readonly cache = new Map<string, CachedYear>();
  /** One reusable record per number of steps: a common year and a leap year differ. */
  private readonly records = new Map<number, SimulationRecord>();
  private readonly now: Clock;
  private runs = 0;

  constructor(now: Clock) {
    this.now = now;
  }

  run(scenario: Scenario): RunOutput {
    const start = this.now();

    const key = JSON.stringify([scenario.conditions, scenario.synthetic]);
    let cached = this.cache.get(key);
    const inputCached = cached !== undefined;
    if (cached) {
      // Move it to the back, as the most recently used.
      this.cache.delete(key);
    } else {
      cached = {
        conditions: generateSyntheticConditions(scenario.conditions, scenario.synthetic),
        baselines: new Map(),
      };
      if (this.cache.size >= CONDITIONS_CACHE_SIZE) {
        this.cache.delete(this.cache.keys().next().value!);
      }
    }
    this.cache.set(key, cached);
    const { conditions } = cached;
    const afterInput = this.now();

    const record = simulate(
      scenario.household,
      conditions,
      createStrategy(scenario.strategy),
      scenario.includeRecord
        ? createRecord(conditions.steps)
        : this.reusableRecord(conditions.steps),
    );
    const afterSimulate = this.now();

    const accounts = account(record, conditions);
    const afterAccounting = this.now();

    let baselineCached = false;
    let comparison;
    if (scenario.baseline) {
      const baselineKey = JSON.stringify(baselineInputs(scenario.household, scenario.baseline));
      let baseline = cached.baselines.get(baselineKey);
      baselineCached = baseline !== undefined;
      if (!baseline) {
        baseline = fossilBaseline(scenario.household, scenario.baseline, conditions);
        cached.baselines.set(baselineKey, baseline);
      }
      comparison = compareWithBaseline(
        scenario.household,
        accounts,
        scenario.baseline,
        conditions,
        baseline,
      );
    }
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
        baselineCached,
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

  private reusableRecord(steps: number): SimulationRecord {
    let record = this.records.get(steps);
    if (!record) {
      record = createRecord(steps);
      this.records.set(steps, record);
    }
    return record;
  }

  /** Number of distinct years of conditions held in the cache. */
  get cachedConditions(): number {
    return this.cache.size;
  }
}
