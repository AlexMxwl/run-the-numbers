import { describe, expect, it } from "vite-plus/test";
import { account } from "#src/accounting/accounts.ts";
import { SelfConsumptionStrategy } from "#src/control/self-consumption.ts";
import { TimeOfUseStrategy } from "#src/control/time-of-use.ts";
import type { Conditions } from "#src/shared/conditions.ts";
import { STEPS_PER_DAY } from "#src/shared/time.ts";
import { simulate } from "#src/simulation/engine.ts";
import { deviceCombinations } from "#src/simulation/household.ts";
import { ALL_DEVICES, smoothYear, roughYear } from "../test-conditions.ts";
import { testHousehold } from "../test-household.ts";

/** Tariffs that vary through the day: the smooth two-rate one and the rough dynamic one. */
const VARYING_TARIFFS = {
  "two-rate": smoothYear("time-of-use"),
  dynamic: roughYear(),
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

      it("never costs more under time-of-use than under self-consumption", () => {
        for (const devices of deviceCombinations()) {
          const household = testHousehold(devices);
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
        const record = simulate(testHousehold(ALL_DEVICES), conditions, new TimeOfUseStrategy());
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
          testHousehold({ ...ALL_DEVICES, solar: false }),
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
    const conditions = smoothYear("flat");
    for (const strategy of [new SelfConsumptionStrategy(), new TimeOfUseStrategy()]) {
      const record = simulate(testHousehold(ALL_DEVICES), conditions, strategy);
      for (let step = 0; step < conditions.steps; step++) {
        if (record.batteryChargeKWh[step]! > 0) expect(record.gridImportKWh[step]).toBe(0);
      }
    }
  });

  it("runs the same as self-consumption on a flat tariff with solar and a battery but no EV", () => {
    const conditions = smoothYear("flat");
    const household = testHousehold({ ...ALL_DEVICES, ev: false });
    const selfConsumption = simulate(household, conditions, new SelfConsumptionStrategy());
    const timeOfUse = simulate(household, conditions, new TimeOfUseStrategy());
    expect(timeOfUse.gridImportKWh).toEqual(selfConsumption.gridImportKWh);
    expect(timeOfUse.batteryDischargeKWh).toEqual(selfConsumption.batteryDischargeKWh);
  });

  describe("on a tariff with a short cheap window and a peak export rate, like Octopus Flux", () => {
    const conditions = fluxYear();
    const isCheap = (slot: number) => slot >= FLUX_CHEAP_START && slot < FLUX_CHEAP_END;
    const isPeak = (slot: number) => slot >= FLUX_PEAK_START && slot < FLUX_PEAK_END;

    it("charges the battery from the grid in the three cheap hours, and only then", () => {
      const record = simulate(testHousehold(ALL_DEVICES), conditions, new TimeOfUseStrategy());
      let gridCharged = 0;
      const wrong: number[] = [];
      for (let step = 0; step < conditions.steps; step++) {
        if (record.batteryChargeKWh[step]! > 0 && record.gridImportKWh[step]! > 0) {
          if (!isCheap(step % STEPS_PER_DAY)) wrong.push(step);
          gridCharged++;
        }
      }
      expect(wrong).toEqual([]);
      expect(gridCharged).toBeGreaterThan(300);
    });

    it("sells from the battery at the peak export rate, and at no other time", () => {
      const record = simulate(testHousehold(ALL_DEVICES), conditions, new TimeOfUseStrategy());
      let selling = 0;
      const wrong: number[] = [];
      for (let step = 0; step < conditions.steps; step++) {
        // Ignore floating-point dust left when the battery exactly meets the home's demand.
        if (record.batteryDischargeKWh[step]! > 0 && record.gridExportKWh[step]! > 1e-6) {
          if (!isPeak(step % STEPS_PER_DAY)) wrong.push(step);
          selling++;
        }
      }
      expect(wrong).toEqual([]);
      expect(selling).toBeGreaterThan(300);
    });

    it("keeps the battery for the home's own use at the peak", () => {
      // Without solar the battery only fills in the cheap hours, so it must ration that
      // charge through the day to have enough left for the peak.
      const household = testHousehold({ ...ALL_DEVICES, solar: false, ev: false });
      const record = simulate(household, conditions, new TimeOfUseStrategy());
      let peakImport = 0;
      let peakDemand = 0;
      for (let step = 0; step < conditions.steps; step++) {
        if (!isPeak(step % STEPS_PER_DAY)) continue;
        peakImport += record.gridImportKWh[step]!;
        peakDemand +=
          record.applianceLoadKWh[step]! + record.heatingKWh[step]! + record.hotWaterKWh[step]!;
      }
      expect(peakImport / peakDemand).toBeLessThan(0.1);
    });

    it("costs less than self-consumption for every set of devices with a battery", () => {
      for (const devices of deviceCombinations()) {
        if (!devices.battery) continue;
        const household = testHousehold(devices);
        const selfConsumption = account(
          simulate(household, conditions, new SelfConsumptionStrategy()),
          conditions,
        );
        const timeOfUse = account(
          simulate(household, conditions, new TimeOfUseStrategy()),
          conditions,
        );
        expect(timeOfUse.annual.netCostPence).toBeLessThan(selfConsumption.annual.netCostPence);
      }
    });
  });
});

/** Octopus Flux's shape: cheap 02:00 to 05:00, a peak 16:00 to 19:00, a day rate otherwise. */
const FLUX_CHEAP_START = 4;
const FLUX_CHEAP_END = 10;
const FLUX_PEAK_START = 32;
const FLUX_PEAK_END = 38;

/** The smooth year on a Flux-shaped tariff, which bands export prices the same way as imports. */
function fluxYear(): Conditions {
  const conditions = smoothYear("flat");
  for (let step = 0; step < conditions.steps; step++) {
    const slot = step % STEPS_PER_DAY;
    const cheap = slot >= FLUX_CHEAP_START && slot < FLUX_CHEAP_END;
    const peak = slot >= FLUX_PEAK_START && slot < FLUX_PEAK_END;
    conditions.importPencePerKWh[step] = cheap ? 20 : peak ? 46 : 33;
    conditions.exportPencePerKWh[step] = cheap ? 6 : peak ? 38 : 14;
  }
  return conditions;
}
