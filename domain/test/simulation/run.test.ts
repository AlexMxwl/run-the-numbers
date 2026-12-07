import { describe, expect, it } from "vite-plus/test";
import type { PeriodTotals } from "#src/accounting/accounts.ts";
import { SelfConsumptionStrategy } from "#src/control/self-consumption.ts";
import { TimeOfUseStrategy } from "#src/control/time-of-use.ts";
import { defaultHousehold } from "#src/simulation/household.ts";
import { runScenario } from "#src/simulation/run.ts";
import { ALL_DEVICES, smoothYear } from "../test-conditions.ts";

/**
 * Annual totals for the default household with every device, on the smooth
 * test year. A model change that moves these should be deliberate: update
 * the numbers in the same change and say why.
 *
 * Last changed when the default heat pump's Carnot fraction fell from 0.45
 * to 0.35, bringing its seasonal COP down to the UK field median of about
 * 2.8: heating and hot water electricity rose by about 30%, and imports,
 * cost and carbon with them. (Before that: hot water became flexible and the
 * weekly legionella cycle was added.)
 */
const GOLDEN: Record<string, Partial<PeriodTotals>> = {
  "Self-consumption": {
    solarKWh: 4475,
    gridImportKWh: 5619,
    gridExportKWh: 587,
    heatingKWh: 3558,
    hotWaterKWh: 732,
    legionellaKWh: 140,
    evKWh: 2204,
    netCostPence: 171729,
    carbonKg: 955,
  },
  "Time of use": {
    solarKWh: 4475,
    gridImportKWh: 6870,
    gridExportKWh: 1708,
    heatingKWh: 3573,
    hotWaterKWh: 738,
    legionellaKWh: 139,
    evKWh: 2199,
    netCostPence: 79726,
    carbonKg: 1116,
  },
};

describe("runScenario: golden annual totals", () => {
  const conditions = smoothYear("time-of-use");
  for (const strategy of [new SelfConsumptionStrategy(), new TimeOfUseStrategy()]) {
    it(`matches for the default household under ${strategy.name}`, () => {
      const { annual } = runScenario(defaultHousehold(ALL_DEVICES), conditions, strategy).accounts;
      for (const [key, expected] of Object.entries(GOLDEN[strategy.name]!)) {
        const actual = annual[key as keyof PeriodTotals];
        // Within 0.1%, allowing for small floating-point differences between machines.
        expect(Math.abs(actual - expected) / expected, key).toBeLessThan(0.001);
      }
    });
  }
});
