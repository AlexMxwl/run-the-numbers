import { describe, expect, it } from "vite-plus/test";
import type { PeriodTotals } from "../../src/accounting/accounts.ts";
import { SelfConsumptionStrategy } from "../../src/control/self-consumption.ts";
import { TimeOfUseStrategy } from "../../src/control/time-of-use.ts";
import { defaultHousehold } from "../../src/simulation/household.ts";
import { runScenario } from "../../src/simulation/run.ts";
import { ALL_DEVICES, fixtureConditions } from "../fixtures.ts";

/**
 * Annual totals for the default household with every device, on the fixture
 * conditions. A model change that moves these should be deliberate: update
 * the numbers in the same change and say why.
 */
const GOLDEN: Record<string, Partial<PeriodTotals>> = {
  "Self-consumption": {
    solarKWh: 4475,
    gridImportKWh: 4652,
    gridExportKWh: 695,
    heatingKWh: 2765,
    hotWaterKWh: 614,
    evKWh: 2175,
    netCostPence: 140505,
    carbonKg: 791,
  },
  "Time of use": {
    solarKWh: 4475,
    gridImportKWh: 5921,
    gridExportKWh: 1859,
    heatingKWh: 2765,
    hotWaterKWh: 614,
    evKWh: 2170,
    netCostPence: 57882,
    carbonKg: 955,
  },
};

describe("golden annual totals", () => {
  const conditions = fixtureConditions("time-of-use");
  for (const strategy of [new SelfConsumptionStrategy(), new TimeOfUseStrategy()]) {
    it(`match for the default household under ${strategy.name}`, () => {
      const { annual } = runScenario(defaultHousehold(ALL_DEVICES), conditions, strategy).accounts;
      for (const [key, expected] of Object.entries(GOLDEN[strategy.name]!)) {
        const actual = annual[key as keyof PeriodTotals];
        // Within 0.1%, allowing for small floating-point differences between machines.
        expect(Math.abs(actual - expected) / expected, key).toBeLessThan(0.001);
      }
    });
  }
});
