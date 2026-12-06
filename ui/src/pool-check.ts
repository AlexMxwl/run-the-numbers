/**
 * A temporary page for running the worker pool in a real browser, until the
 * benchmark panel replaces it. Open /pool-check.html while `vp dev` runs.
 */
import { DEFAULT_REQUEST, type TariffKind } from "@rtn/api";
import { defaultHousehold, deviceCombinations } from "@rtn/domain";
import { type Scenario, type StrategyName, createBrowserPool, defaultPoolSize } from "@rtn/worker";

const STRATEGIES: StrategyName[] = ["self-consumption", "time-of-use"];
const TARIFFS: TariffKind[] = ["flat", "time-of-use", "dynamic"];

function batch(): Scenario[] {
  const scenarios: Scenario[] = [];
  for (const devices of deviceCombinations()) {
    for (const strategy of STRATEGIES) {
      for (const tariff of TARIFFS) {
        scenarios.push({
          id: String(scenarios.length),
          household: defaultHousehold(devices),
          strategy,
          conditions: { ...DEFAULT_REQUEST, tariff },
          synthetic: { seed: 1 },
        });
      }
    }
  }
  return scenarios;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** 1, 2, 4 … up to the default pool size, always including the default size itself. */
function poolSizes(): number[] {
  const largest = defaultPoolSize();
  const sizes: number[] = [];
  for (let size = 1; size < largest; size *= 2) sizes.push(size);
  sizes.push(largest);
  return sizes;
}

const button = document.querySelector<HTMLButtonElement>("#run")!;
const status = document.querySelector<HTMLSpanElement>("#status")!;
const table = document.querySelector<HTMLTableElement>("#results")!;
const body = table.querySelector("tbody")!;

button.addEventListener("click", async () => {
  button.disabled = true;
  body.replaceChildren();
  table.hidden = false;
  const scenarios = batch();
  for (const size of poolSizes()) {
    status.textContent = `Running with ${size} worker${size === 1 ? "" : "s"}…`;
    const pool = createBrowserPool(size);
    const startupMs = await pool.ready();
    const cold = await pool.run(scenarios);
    const warm = await pool.run(scenarios);
    pool.terminate();
    const cells = [
      size,
      startupMs.toFixed(0),
      cold.wallMs.toFixed(0),
      warm.wallMs.toFixed(0),
      warm.runsPerSecond.toFixed(0),
      median(warm.results.map((entry) => entry.result.timings.simulateMs)).toFixed(2),
      median(warm.results.map((entry) => entry.overheadMs)).toFixed(2),
    ];
    const row = document.createElement("tr");
    for (const value of cells) {
      const cell = document.createElement("td");
      cell.textContent = String(value);
      row.append(cell);
    }
    body.append(row);
  }
  status.textContent = `Done. ${navigator.hardwareConcurrency} CPU cores reported.`;
  button.disabled = false;
});
