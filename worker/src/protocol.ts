/**
 * Messages between the WorkerPool (on the page) and each scenario worker.
 *
 * Only small, plain data crosses between threads: a scenario says how to
 * generate its inputs (a request and a seed), not the inputs themselves.
 * Half-hourly records only come back when asked for, and then as
 * transferred buffers, which move to the page without being copied.
 */
import type { ConditionsRequest, SyntheticOptions } from "@rtn/api";
import type {
  Accounts,
  BaselineComparison,
  BaselineConfig,
  HouseholdConfig,
  SimulationRecord,
} from "@rtn/domain";

/** The control strategies a scenario can name. */
export type StrategyName = "self-consumption" | "time-of-use";

/** One simulation to run: a household, a strategy, and how to generate a year of conditions. */
export interface Scenario {
  /** Chosen by the caller, and returned with the result so it can be matched up. */
  readonly id: string;
  readonly household: HouseholdConfig;
  readonly strategy: StrategyName;
  readonly conditions: ConditionsRequest;
  /** Generator settings. Scenarios with the same request and settings share cached inputs. */
  readonly synthetic: SyntheticOptions;
  /** Return the full half-hourly record as well as the totals. Leave off unless it will be charted. */
  readonly includeRecord?: boolean;
  /** Also compare with a fossil-fuel baseline: a gas boiler and a petrol car. */
  readonly baseline?: BaselineConfig;
}

/** How long each phase of one run took inside the worker, milliseconds. */
export interface RunTimings {
  /** Generating the year of conditions; near zero when they came from the cache. */
  readonly inputMs: number;
  /** True when the conditions were already cached in this worker. */
  readonly inputCached: boolean;
  /** The engine loop. */
  readonly simulateMs: number;
  /** Monthly and annual totals. */
  readonly accountingMs: number;
  /** The fossil-fuel baseline comparison; 0 when none was asked for, and small when the baseline was cached. */
  readonly baselineMs: number;
  /** True when this year's baseline for the same home was already worked out in this worker. */
  readonly baselineCached: boolean;
  /** The whole run inside the worker, start to finish. */
  readonly totalMs: number;
  /** How many runs this worker had done before this one; 0 is the cold, first run. */
  readonly runIndex: number;
}

export interface ScenarioResult {
  readonly id: string;
  readonly accounts: Accounts;
  readonly timings: RunTimings;
  /** Calculations the engine made: one per channel per step. */
  readonly calculations: number;
  readonly record?: SimulationRecord;
  readonly comparison?: BaselineComparison;
}

/** Page to worker. */
export type ToWorker = { readonly type: "run"; readonly scenario: Scenario };

/** Worker to page. */
export type FromWorker =
  | { readonly type: "ready" }
  | { readonly type: "result"; readonly result: ScenarioResult }
  | { readonly type: "error"; readonly id: string; readonly message: string };
