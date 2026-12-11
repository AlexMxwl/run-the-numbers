import { describe, expect, it } from "vite-plus/test";
import {
  type BaselineConfig,
  type WholeHomeTotals,
  compareWithBaseline,
} from "#src/baseline/comparison.ts";
import { DEFAULT_FOSSIL } from "#src/baseline/fossil.ts";
import { account } from "#src/accounting/accounts.ts";
import { SelfConsumptionStrategy } from "#src/control/self-consumption.ts";
import { TimeOfUseStrategy } from "#src/control/time-of-use.ts";
import type { ControlStrategy } from "#src/control/strategy.ts";
import type { Conditions } from "#src/shared/conditions.ts";
import { simulate } from "#src/simulation/engine.ts";
import {
  DEFAULT_EV,
  DEFAULT_HEATING,
  type DeviceSelection,
  defaultHousehold,
  deviceCombinations,
} from "#src/simulation/household.ts";
import { roughYear, smoothYear } from "../test-conditions.ts";

const CONFIG: BaselineConfig = {
  building: DEFAULT_HEATING.building,
  hotWater: DEFAULT_HEATING.hotWater,
  weekdayKm: DEFAULT_EV.weekdayKm,
  fossil: DEFAULT_FOSSIL,
};

const YEARS = [
  ["smooth", smoothYear("time-of-use")],
  ["rough", roughYear()],
] as const;

function compare(
  devices: DeviceSelection,
  conditions: Conditions,
  strategy: ControlStrategy = new SelfConsumptionStrategy(),
) {
  const household = defaultHousehold(devices);
  const accounts = account(simulate(household, conditions, strategy), conditions);
  return {
    annual: accounts.annual,
    monthly: accounts.monthly,
    comparison: compareWithBaseline(household, accounts, CONFIG, conditions),
  };
}

function expectTotalsAddUp(totals: WholeHomeTotals) {
  const fuels = [totals.electricity, totals.gas, totals.petrol].filter((fuel) => fuel !== null);
  expect(totals.totalCostPence).toBeCloseTo(
    fuels.reduce((sum, fuel) => sum + fuel!.costPence, 0),
    6,
  );
  expect(totals.totalCarbonKg).toBeCloseTo(
    fuels.reduce((sum, fuel) => sum + fuel!.carbonKg, 0),
    6,
  );
  // Each fuel's months add up to its year.
  for (const fuel of fuels) {
    expect(fuel!.monthlyCarbonKg).toHaveLength(12);
    expect(fuel!.monthlyCarbonKg.reduce((sum, kg) => sum + kg, 0)).toBeCloseTo(fuel!.carbonKg, 6);
    expect(fuel!.monthlyCostPence).toHaveLength(12);
    expect(fuel!.monthlyCostPence.reduce((sum, pence) => sum + pence, 0)).toBeCloseTo(
      fuel!.costPence,
      6,
    );
  }
}

describe.each(YEARS)("baseline comparison: %s year", (_, conditions) => {
  const allCombinations = [
    { solar: false, battery: false, heatPump: false, ev: false },
    ...deviceCombinations(),
  ];

  it("matches the baseline exactly for a home with no devices", () => {
    const { comparison } = compare(allCombinations[0]!, conditions);
    expect(comparison.system).toEqual(comparison.baseline);
    expect(comparison.savingPence).toBe(0);
    expect(comparison.carbonSavedKg).toBe(0);
  });

  it("keeps gas unless there is a heat pump, and petrol unless there is an EV", () => {
    for (const devices of allCombinations) {
      const { comparison } = compare(devices, conditions);
      const { baseline, system } = comparison;
      expect(system.gas === null).toBe(devices.heatPump);
      expect(system.petrol === null).toBe(devices.ev);
      if (system.gas !== null) expect(system.gas).toEqual(baseline.gas);
      if (system.petrol !== null) expect(system.petrol).toEqual(baseline.petrol);
    }
  });

  it("leaves petrol out of both when driving is not counted", () => {
    const household = defaultHousehold({ solar: true, battery: false, heatPump: true, ev: false });
    const accounts = account(
      simulate(household, conditions, new SelfConsumptionStrategy()),
      conditions,
    );
    const comparison = compareWithBaseline(
      household,
      accounts,
      { ...CONFIG, drives: false },
      conditions,
    );
    expect(comparison.baseline.petrol).toBeNull();
    expect(comparison.system.petrol).toBeNull();
    expectTotalsAddUp(comparison.baseline);
  });

  it("counts the system's electricity from its own run, and adds every fuel into the totals", () => {
    for (const devices of allCombinations) {
      const { annual, monthly, comparison } = compare(devices, conditions);
      expect(comparison.system.electricity).toEqual({
        amount: annual.gridImportKWh,
        costPence: annual.netCostPence,
        carbonKg: annual.carbonKg,
        monthlyCarbonKg: monthly.map((month) => month.carbonKg),
        monthlyCostPence: monthly.map((month) => month.netCostPence),
      });
      expectTotalsAddUp(comparison.system);
      expectTotalsAddUp(comparison.baseline);
      expect(comparison.savingPence).toBeCloseTo(
        comparison.baseline.totalCostPence - comparison.system.totalCostPence,
        6,
      );
      expect(comparison.carbonSavedKg).toBeCloseTo(
        comparison.baseline.totalCarbonKg - comparison.system.totalCarbonKg,
        6,
      );
    }
  });

  it("has the same baseline whatever the household's solar, battery or strategy", () => {
    const baselines = deviceCombinations()
      .filter((devices) => !devices.heatPump)
      .flatMap((devices) =>
        [new SelfConsumptionStrategy(), new TimeOfUseStrategy()].map(
          (strategy) => compare(devices, conditions, strategy).comparison.baseline,
        ),
      );
    for (const baseline of baselines) expect(baseline).toEqual(baselines[0]);
  });
});
