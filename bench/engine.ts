/**
 * Times the simulation engine in Node, without browsers or workers, to give
 * a baseline for each phase of a run. Run with `vp run bench`.
 */
import {
  DEFAULT_REQUEST,
  defaultHousehold,
  generateSyntheticConditions,
  type TariffKind,
} from "../api/src/index.ts";
import {
  type ControlStrategy,
  SelfConsumptionStrategy,
  TimeOfUseStrategy,
  account,
  createRecord,
  deviceCombinations,
  simulate,
} from "../domain/src/index.ts";

const TARIFFS: TariffKind[] = ["flat", "heat-pump", "dynamic"];
const ALL_DEVICES = { solar: true, battery: true, heatPump: true, ev: true };
const REPEATS = 50;

const now = () => performance.now();
const ms = (x: number) => x.toFixed(2).padStart(8);

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
}

// Input generation, once per tariff.
const generationMs: number[] = [];
const conditions = TARIFFS.map((tariff) => {
  const start = now();
  const result = generateSyntheticConditions({ ...DEFAULT_REQUEST, tariff }, { seed: 1 });
  generationMs.push(now() - start);
  return result;
});
const defaultConditions = conditions[1]!;

// One household, run repeatedly: the first run is cold, before the JIT has optimised the loop.
const household = defaultHousehold(ALL_DEVICES);
const record = createRecord(defaultConditions.steps);
const loopMs: number[] = [];
const accountingMs: number[] = [];
for (let i = 0; i <= REPEATS; i++) {
  const strategy = new TimeOfUseStrategy();
  const start = now();
  simulate(household, defaultConditions, strategy, record);
  const afterLoop = now();
  account(record, defaultConditions);
  loopMs.push(afterLoop - start);
  accountingMs.push(now() - afterLoop);
}
const [coldLoop, ...warmLoop] = loopMs;
const [coldAccounting, ...warmAccounting] = accountingMs;

// A batch like a real "which system is best for me" question: 15 device combinations × 3 tariffs (flat, heat pump, dynamic) × 2 strategies.
const strategies: (() => ControlStrategy)[] = [
  () => new SelfConsumptionStrategy(),
  () => new TimeOfUseStrategy(),
];
let runs = 0;
const batchStart = now();
for (const devices of deviceCombinations()) {
  for (const tariffConditions of conditions) {
    for (const makeStrategy of strategies) {
      account(
        simulate(defaultHousehold(devices), tariffConditions, makeStrategy(), record),
        tariffConditions,
      );
      runs++;
    }
  }
}
const batchMs = now() - batchStart;

console.log(`Simulation engine benchmark (Node, one thread)\n`);
console.log(
  `Input generation, one year           ${ms(generationMs.reduce((total, value) => total + value) / generationMs.length)} ms mean`,
);
console.log(`Engine loop, all devices, cold run   ${ms(coldLoop!)} ms`);
console.log(`Engine loop, warm, median            ${ms(percentile(warmLoop, 0.5))} ms`);
console.log(`Engine loop, warm, 95th percentile   ${ms(percentile(warmLoop, 0.95))} ms`);
console.log(`Accounting, cold run                 ${ms(coldAccounting!)} ms`);
console.log(`Accounting, warm, median             ${ms(percentile(warmAccounting, 0.5))} ms`);
console.log(
  `Batch of ${runs} runs (loop + accounts)   ${ms(batchMs)} ms total, ${ms(batchMs / runs)} ms per run`,
);
