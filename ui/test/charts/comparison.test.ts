import { DEFAULT_REQUEST, type TariffKind, BUNDLED_DEFAULTS, defaultHousehold } from "@rtn/api";
import { deviceCombinations } from "@rtn/domain";
import { ScenarioRunner } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { BASELINE_NAME, SYSTEM_NAME, carbonBySetup, costBySetup } from "#src/charts/comparison.ts";
import { penceToPounds } from "#src/format.ts";

const TARIFFS: TariffKind[] = ["flat", "heat-pump", "dynamic"];
const baseline = {
  building: BUNDLED_DEFAULTS.heating.building,
  hotWater: BUNDLED_DEFAULTS.heating.hotWater,
  weekdayKm: BUNDLED_DEFAULTS.ev.weekdayKm,
  fossil: BUNDLED_DEFAULTS.fossil,
};

/** Comparisons from real runs: every device combination on every tariff. */
function comparisons() {
  const runner = new ScenarioRunner(() => performance.now());
  return TARIFFS.flatMap((tariff) =>
    deviceCombinations().map(
      (devices, index) =>
        runner.run({
          id: String(index),
          household: defaultHousehold(devices),
          strategy: "time-of-use",
          conditions: { ...DEFAULT_REQUEST, tariff },
          synthetic: { seed: 2 },
          baseline,
        }).result.comparison!,
    ),
  );
}

describe("whole-home comparison rows", () => {
  it("has the baseline first and the system second, with fuels adding up to each total", () => {
    for (const comparison of comparisons()) {
      const cost = costBySetup(comparison);
      const carbon = carbonBySetup(comparison);
      expect(cost.map((row) => row.setup)).toEqual([BASELINE_NAME, SYSTEM_NAME]);
      expect(carbon.map((row) => row.setup)).toEqual([BASELINE_NAME, SYSTEM_NAME]);
      const totals = [comparison.baseline, comparison.system];
      cost.forEach((row, index) =>
        expect(row.electricity + row.gas + row.petrol).toBeCloseTo(
          penceToPounds(totals[index]!.totalCostPence),
          6,
        ),
      );
      carbon.forEach((row, index) =>
        expect(row.electricity + row.gas + row.petrol).toBeCloseTo(totals[index]!.totalCarbonKg, 6),
      );
    }
  });
});
