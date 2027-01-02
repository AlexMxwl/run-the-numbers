/**
 * Measures the battery size search: how many runs it takes against running
 * every size, and the best sizes it finds. Runs in one thread, in Node.
 * Usage: vpx bench/sizing.ts
 */
import { ScenarioRunner } from "../worker/src/runner.ts";
import { BUNDLED_DEFAULTS } from "../api/src/index.ts";
import { defaultInputs } from "../ui/src/inputs/inputs.ts";
import { batterySizes } from "../ui/src/inputs/battery-sizes.ts";
import { hasBattery, variants } from "../ui/src/ranking/permutations.ts";
import { withLifetimeFigures } from "../ui/src/ranking/ranking.ts";
import { mostRuns, rankInRounds } from "../ui/src/ranking/rounds.ts";
import { sizeCurves } from "../ui/src/ranking/sizing.ts";

/** Years of weather: the search's choices held steady from 1 to 5 years, so 1 is enough to time it. */
const years = 1;
const inputs = { ...defaultInputs(BUNDLED_DEFAULTS), weatherYears: years };
const runner = new ScenarioRunner(() => performance.now());
const start = performance.now();
const {
  sizeRows: rows,
  rounds,
  batch,
} = await rankInRounds(inputs, async (runs) => ({
  results: runs.map(({ scenario }) => ({
    result: runner.run(scenario).result,
    workerIndex: 0,
    roundTripMs: 0,
    overheadMs: 0,
  })),
  wallMs: 0,
  runsPerSecond: 0,
}));
const wallMs = performance.now() - start;
const all = variants(inputs.devices);
const withoutSizing = all.length * years;
const every = mostRuns(inputs);
console.log(`${years} year(s) of weather, ${batterySizes(inputs.batterySizing).length} sizes`);
console.log(`Setups: ${all.length}, ${all.filter(hasBattery).length} with a battery`);
console.log(
  `Runs: ${batch.results.length} in ${rounds} rounds, against ${every} for every size and ${withoutSizing} at one size`,
);
console.log(
  `Time: ${(wallMs / 1000).toFixed(1)} s in one thread, ${(wallMs / batch.results.length).toFixed(1)} ms a run`,
);
const curves = [...sizeCurves(withLifetimeFigures(rows, inputs), inputs).values()];
const count = (pick: (c: (typeof curves)[number]) => number) => {
  const tally = new Map<number, number>();
  for (const c of curves) tally.set(pick(c), (tally.get(pick(c)) ?? 0) + 1);
  return [...tally]
    .sort((a, b) => a[0] - b[0])
    .map(([kWh, n]) => `${kWh} kWh × ${n}`)
    .join(", ");
};
console.log(`Best value: ${count((c) => c.bestForCost.kWh)}`);
console.log(`Lowest carbon: ${count((c) => c.bestForCarbon.kWh)}`);
console.log(`Sizes tried per setup: ${count((c) => c.points.length).replaceAll(" kWh", " sizes")}`);
