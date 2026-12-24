import { describe, expect, it } from "vite-plus/test";
import type { PeriodTotals } from "#src/accounting/accounts.ts";
import { SelfConsumptionStrategy } from "#src/control/self-consumption.ts";
import { TimeOfUseStrategy } from "#src/control/time-of-use.ts";
import { runScenario } from "#src/simulation/run.ts";
import { ALL_DEVICES, smoothYear } from "../test-conditions.ts";
import { testHousehold } from "../test-household.ts";

/**
 * Annual totals for the default household with every device, on the smooth
 * test year. A model change that moves these should be deliberate: update
 * the numbers in the same change and say why.
 *
 * Last changed when the weekly legionella cycle moved to a set time, 03:00, whatever the
 * strategy. The heat pump now always fills the cylinder before the immersion heater starts, so
 * the immersion heater uses 12% less. Self-consumption used to run the cycle by day, mostly
 * around 08:00 at the day rate, and 03:00 is in the cheap hours, so its cost fell by 2%.
 * (Before that: cooking got its own times of day within the appliance
 * load: the same electricity over the year, a little more of it at meal times.
 * Imports, cost and carbon each moved by under 0.6%, and exports by up to 2.5%.
 * Before that: time of use learned to hold the battery for more expensive
 * half-hours and to sell what the home will not need when the export price
 * beats the next cheap import price after losses. On the smooth year it now
 * sells at 15 p/kWh what it bought at 7 p/kWh: its cost fell by 16%, its
 * imports rose by 19%, its exports by 73% and its carbon by 15%, and with
 * more grid charging at night against the import limit it pre-heats a little
 * less (heating down 3%). Self-consumption did not move. Before that: the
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
    gridImportKWh: 5815,
    gridExportKWh: 562.2,
    heatingKWh: 3561,
    hotWaterKWh: 746.3,
    legionellaKWh: 122.6,
    evKWh: 2424,
    netCostPence: 173730,
    carbonKg: 984.2,
  },
  "Time of use": {
    solarKWh: 4475,
    gridImportKWh: 9051,
    gridExportKWh: 3390,
    heatingKWh: 3797,
    hotWaterKWh: 740.5,
    legionellaKWh: 122.6,
    evKWh: 2419,
    netCostPence: 56823,
    carbonKg: 1404,
  },
};

describe("runScenario: golden annual totals", () => {
  const conditions = smoothYear("time-of-use");
  for (const strategy of [new SelfConsumptionStrategy(), new TimeOfUseStrategy()]) {
    it(`matches for the default household under ${strategy.name}`, () => {
      const { annual } = runScenario(testHousehold(ALL_DEVICES), conditions, strategy).accounts;
      for (const [key, expected] of Object.entries(GOLDEN[strategy.name]!)) {
        const actual = annual[key as keyof PeriodTotals];
        // Within 0.1%, allowing for small floating-point differences between machines.
        expect(Math.abs(actual - expected) / expected, key).toBeLessThan(0.001);
      }
    });
  }
});
