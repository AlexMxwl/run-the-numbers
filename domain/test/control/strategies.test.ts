import { describe, expect, it } from "vite-plus/test";
import { account } from "../../src/accounting/accounts.ts";
import { SelfConsumptionStrategy } from "../../src/control/self-consumption.ts";
import { TimeOfUseStrategy } from "../../src/control/time-of-use.ts";
import type { Conditions } from "../../src/shared/conditions.ts";
import { STEPS_PER_DAY } from "../../src/shared/time.ts";
import { simulate } from "../../src/simulation/engine.ts";
import { defaultHousehold, deviceCombinations } from "../../src/simulation/household.ts";
import { ALL_DEVICES, fixtureConditions, roughConditions } from "../fixtures.ts";

/** Tariffs that vary through the day: the smooth two-rate one and the rough dynamic one. */
const VARYING_TARIFFS = {
  "two-rate": fixtureConditions("time-of-use"),
  dynamic: roughConditions(),
};

/** The time-of-use strategy treats the cheapest quarter of each day's half-hours as cheap. */
const CHEAP_SLOTS_PER_DAY = STEPS_PER_DAY / 4;

/**
 * For each step, the highest price that still counts as cheap that day: the
 * price of the 12th cheapest half-hour. Worked out from the prices alone.
 */
function cheapThresholds(conditions: Conditions): Float32Array {
  const thresholds = new Float32Array(conditions.steps);
  for (let dayStart = 0; dayStart < conditions.steps; dayStart += STEPS_PER_DAY) {
    const dayPrices = conditions.importPencePerKWh.slice(dayStart, dayStart + STEPS_PER_DAY).sort();
    thresholds.fill(dayPrices[CHEAP_SLOTS_PER_DAY - 1]!, dayStart, dayStart + STEPS_PER_DAY);
  }
  return thresholds;
}

describe("control strategies", () => {
  for (const [tariffName, conditions] of Object.entries(VARYING_TARIFFS)) {
    describe(`${tariffName} tariff`, () => {
      const thresholds = cheapThresholds(conditions);

      it("time-of-use is never more expensive than self-consumption", () => {
        for (const devices of deviceCombinations()) {
          const household = defaultHousehold(devices);
          const selfConsumption = account(
            simulate(household, conditions, new SelfConsumptionStrategy()),
            conditions,
          );
          const timeOfUse = account(
            simulate(household, conditions, new TimeOfUseStrategy()),
            conditions,
          );
          expect(timeOfUse.annual.netCostPence).toBeLessThanOrEqual(
            selfConsumption.annual.netCostPence + 1,
          );
        }
      });

      it("charges the battery from the grid only in the day's cheapest half-hours", () => {
        const record = simulate(defaultHousehold(ALL_DEVICES), conditions, new TimeOfUseStrategy());
        let gridCharged = 0;
        const wrong: number[] = [];
        for (let step = 0; step < conditions.steps; step++) {
          if (record.batteryChargeKWh[step]! > 0 && record.gridImportKWh[step]! > 0) {
            if (conditions.importPencePerKWh[step]! > thresholds[step]!) wrong.push(step);
            gridCharged++;
          }
        }
        expect(wrong).toEqual([]);
        expect(gridCharged).toBeGreaterThan(300);
      });

      it("does most EV charging in the day's cheapest half-hours", () => {
        const record = simulate(
          defaultHousehold({ ...ALL_DEVICES, solar: false }),
          conditions,
          new TimeOfUseStrategy(),
        );
        let cheapKWh = 0;
        let totalKWh = 0;
        for (let step = 0; step < conditions.steps; step++) {
          totalKWh += record.evChargeKWh[step]!;
          if (conditions.importPencePerKWh[step]! <= thresholds[step]!) {
            cheapKWh += record.evChargeKWh[step]!;
          }
        }
        expect(cheapKWh / totalKWh).toBeGreaterThan(0.95);
      });
    });
  }

  it("never charges the battery from the grid on a flat tariff", () => {
    const conditions = fixtureConditions("flat");
    for (const strategy of [new SelfConsumptionStrategy(), new TimeOfUseStrategy()]) {
      const record = simulate(defaultHousehold(ALL_DEVICES), conditions, strategy);
      for (let step = 0; step < conditions.steps; step++) {
        if (record.batteryChargeKWh[step]! > 0) expect(record.gridImportKWh[step]).toBe(0);
      }
    }
  });
});
