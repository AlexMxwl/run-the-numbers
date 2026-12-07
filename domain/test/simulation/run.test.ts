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
 * Last changed when hot water became flexible and the weekly legionella cycle
 * was added: strategies now top up the tank with spare solar (and, under time
 * of use, in cheap hours), and the immersion heater adds about 140 kWh a year.
 */
const GOLDEN: Record<string, Partial<PeriodTotals>> = {
  "Self-consumption": {
    solarKWh: 4475,
    gridImportKWh: 4726,
    gridExportKWh: 645,
    heatingKWh: 2767,
    hotWaterKWh: 569,
    legionellaKWh: 140,
    evKWh: 2204,
    netCostPence: 144508,
    carbonKg: 804,
  },
  "Time of use": {
    solarKWh: 4475,
    gridImportKWh: 6082,
    gridExportKWh: 1898,
    heatingKWh: 2779,
    hotWaterKWh: 574,
    legionellaKWh: 139,
    evKWh: 2199,
    netCostPence: 57270,
    carbonKg: 979,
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
