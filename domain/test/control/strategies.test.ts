import { describe, expect, it } from "vite-plus/test";
import { account } from "../../src/accounting/accounts.ts";
import { SelfConsumptionStrategy } from "../../src/control/self-consumption.ts";
import { TimeOfUseStrategy } from "../../src/control/time-of-use.ts";
import { simulate } from "../../src/simulation/engine.ts";
import { defaultHousehold, deviceCombinations } from "../../src/simulation/household.ts";
import { ALL_DEVICES, fixtureConditions } from "../fixtures.ts";

describe("control strategies", () => {
  it("time-of-use is never more expensive than self-consumption on a time-of-use tariff", () => {
    const conditions = fixtureConditions("time-of-use");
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

  it("charges the battery from the grid only in the cheap window", () => {
    const conditions = fixtureConditions("time-of-use");
    const r = simulate(defaultHousehold(ALL_DEVICES), conditions, new TimeOfUseStrategy());
    let gridCharged = 0;
    for (let t = 0; t < conditions.steps; t++) {
      if (r.batteryChargeKWh[t]! > 0 && r.gridImportKWh[t]! > 0) {
        expect(conditions.importPencePerKWh[t]).toBe(7);
        gridCharged++;
      }
    }
    expect(gridCharged).toBeGreaterThan(300);
  });

  it("never charges the battery from the grid on a flat tariff", () => {
    const conditions = fixtureConditions("flat");
    for (const strategy of [new SelfConsumptionStrategy(), new TimeOfUseStrategy()]) {
      const r = simulate(defaultHousehold(ALL_DEVICES), conditions, strategy);
      for (let t = 0; t < conditions.steps; t++) {
        if (r.batteryChargeKWh[t]! > 0) expect(r.gridImportKWh[t]).toBe(0);
      }
    }
  });

  it("charges the EV during the cheap window under time-of-use", () => {
    const conditions = fixtureConditions("time-of-use");
    const r = simulate(
      defaultHousehold({ ...ALL_DEVICES, solar: false }),
      conditions,
      new TimeOfUseStrategy(),
    );
    let cheap = 0;
    let total = 0;
    for (let t = 0; t < conditions.steps; t++) {
      total += r.evChargeKWh[t]!;
      if (conditions.importPencePerKWh[t] === 7) cheap += r.evChargeKWh[t]!;
    }
    expect(cheap / total).toBeGreaterThan(0.95);
  });
});
