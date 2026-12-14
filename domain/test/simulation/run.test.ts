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
 * Last changed when time of use learned to hold the battery for dearer
 * half-hours and to sell what the home will not need when the export price
 * beats the next cheap import price after losses. On the smooth year it now
 * sells at 15 p/kWh what it bought at 7 p/kWh: its cost fell by 16%, its
 * imports rose by 19%, its exports by 73% and its carbon by 15%, and with
 * more grid charging at night against the import limit it pre-heats a little
 * less (heating down 3%). Self-consumption did not move. (Before that: the
 * EV's default weekday distance rose from 40 km to 44 km, to match the
 * average car's yearly mileage: EV charging rose by 10%, and imports, cost
 * and carbon by 1 to 4%. Before that: the heat pump
 * learned to pre-heat the home up to 1 °C above its setpoint: in cheap hours
 * under time of use, and with spare solar under both strategies. Time of use now heats more (running warmer loses
 * more heat) but far more cheaply: its cost fell by about 17%, and its
 * imports, exports and carbon rose by 6 to 16%. Self-consumption moved by under
 * 1%. Before that, the default heat pump's Carnot fraction fell from 0.45 to
 * 0.35, bringing its seasonal COP down to the UK field median of about 2.8;
 * and before that, hot water became flexible and the weekly legionella cycle
 * was added.)
 */
const GOLDEN: Record<string, Partial<PeriodTotals>> = {
  "Self-consumption": {
    solarKWh: 4475,
    gridImportKWh: 5799,
    gridExportKWh: 545,
    heatingKWh: 3560,
    hotWaterKWh: 732,
    legionellaKWh: 140,
    evKWh: 2424,
    netCostPence: 177330,
    carbonKg: 983,
  },
  "Time of use": {
    solarKWh: 4475,
    gridImportKWh: 9087,
    gridExportKWh: 3416,
    heatingKWh: 3796,
    hotWaterKWh: 734,
    legionellaKWh: 139,
    evKWh: 2419,
    netCostPence: 56502,
    carbonKg: 1409,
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
