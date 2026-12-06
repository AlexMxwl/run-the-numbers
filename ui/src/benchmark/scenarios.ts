/**
 * The batches the benchmark panel runs. Each resembles a question someone
 * might really ask, so the timings say something about real use.
 */
import { DEFAULT_REQUEST, DEFAULT_SEED, type TariffKind } from "@rtn/api";
import { type DeviceSelection, defaultHousehold, deviceCombinations } from "@rtn/domain";
import type { Scenario, StrategyName } from "@rtn/worker";

export type BenchmarkName = "single" | "combinations" | "battery-sweep" | "scaling";

/** How many times the single-run benchmark repeats its one household. */
export const SINGLE_REPEATS = 20;

/** The battery sizes the sweep tries, kWh: 0 to 20 in steps of 0.5. */
export const SWEEP_LARGEST_KWH = 20;
export const SWEEP_STEP_KWH = 0.5;

const ALL_DEVICES: DeviceSelection = { solar: true, battery: true, heatPump: true, ev: true };
const STRATEGIES: StrategyName[] = ["self-consumption", "time-of-use"];
const TARIFFS: TariffKind[] = ["flat", "time-of-use", "dynamic"];

export interface BenchmarkInfo {
  readonly name: BenchmarkName;
  readonly title: string;
  readonly description: string;
}

export const BENCHMARKS: readonly BenchmarkInfo[] = [
  {
    name: "single",
    title: "Single run, repeated",
    description: `One household with every device, run ${SINGLE_REPEATS} times in one worker, to compare the cold first run with warm ones.`,
  },
  {
    name: "combinations",
    title: "Which system is best?",
    description:
      "All 15 combinations of solar, battery, heat pump and EV, on 3 tariffs and 2 strategies: 90 runs.",
  },
  {
    name: "battery-sweep",
    title: "Battery size sweep",
    description: `A household with every device and a battery from 0 to ${SWEEP_LARGEST_KWH} kWh in ${SWEEP_STEP_KWH} kWh steps, on the time-of-use strategy and tariff: ${sweepSizes().length} runs.`,
  },
  {
    name: "scaling",
    title: "Scaling test",
    description:
      "The 90-run batch at every pool size from 1 worker up to one per CPU core, to see how far running in parallel helps.",
  },
];

/** The default site and seed, with the given tariff. */
function scenario(
  id: string,
  household: Scenario["household"],
  strategy: StrategyName,
  tariff: TariffKind,
): Scenario {
  return {
    id,
    household,
    strategy,
    conditions: { ...DEFAULT_REQUEST, tariff },
    synthetic: { seed: DEFAULT_SEED },
  };
}

export function singleRunBatch(): Scenario[] {
  return Array.from({ length: SINGLE_REPEATS }, (_, index) =>
    scenario(`single-${index}`, defaultHousehold(ALL_DEVICES), "time-of-use", "time-of-use"),
  );
}

export function combinationBatch(): Scenario[] {
  const scenarios: Scenario[] = [];
  for (const devices of deviceCombinations()) {
    for (const strategy of STRATEGIES) {
      for (const tariff of TARIFFS) {
        scenarios.push(
          scenario(`combination-${scenarios.length}`, defaultHousehold(devices), strategy, tariff),
        );
      }
    }
  }
  return scenarios;
}

/** 0, 0.5, 1 … 20 kWh, counted in whole steps so floating-point sums cannot drift. */
export function sweepSizes(): number[] {
  const steps = Math.round(SWEEP_LARGEST_KWH / SWEEP_STEP_KWH);
  return Array.from({ length: steps + 1 }, (_, step) => step * SWEEP_STEP_KWH);
}

export function batterySweepBatch(): Scenario[] {
  const household = defaultHousehold(ALL_DEVICES);
  return sweepSizes().map((capacityKWh) =>
    scenario(
      `sweep-${capacityKWh}`,
      { ...household, battery: { ...household.battery!, capacityKWh } },
      "time-of-use",
      "time-of-use",
    ),
  );
}

/** Every pool size from 1 up to the given number of cores. */
export function scalingPoolSizes(cores: number): number[] {
  return Array.from({ length: Math.max(1, cores) }, (_, index) => index + 1);
}
