import { describe, expect, it } from "vite-plus/test";
import {
  type BaselineConfig,
  type WholeHomeTotals,
  compareWithBaseline,
  repriceComparison,
} from "#src/baseline/comparison.ts";
import { account } from "#src/accounting/accounts.ts";
import { SelfConsumptionStrategy } from "#src/control/self-consumption.ts";
import { TimeOfUseStrategy } from "#src/control/time-of-use.ts";
import type { ControlStrategy } from "#src/control/strategy.ts";
import type { Conditions } from "#src/shared/conditions.ts";
import { simulate } from "#src/simulation/engine.ts";
import { type DeviceSelection, deviceCombinations } from "#src/simulation/household.ts";
import { roughYear, smoothYear } from "../test-conditions.ts";
import { TEST_EV, TEST_FOSSIL, TEST_HEATING, testHousehold } from "../test-household.ts";

const CONFIG: BaselineConfig = {
  building: TEST_HEATING.building,
  hotWater: TEST_HEATING.hotWater,
  weekdayKm: TEST_EV.weekdayKm,
  // Kept, so there is a gas standing charge for a heat pump home to keep paying or disconnect.
  fossil: {
    ...TEST_FOSSIL,
    prices: { ...TEST_FOSSIL.prices, scrapGasStandingCharge: false },
  },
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
  const household = testHousehold(devices);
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

  it("burns gas unless there is a heat pump, and petrol unless there is an EV", () => {
    for (const devices of allCombinations) {
      const { comparison } = compare(devices, conditions);
      const { baseline, system } = comparison;
      expect(system.petrol === null).toBe(devices.ev);
      if (system.petrol !== null) expect(system.petrol).toEqual(baseline.petrol);
      if (devices.heatPump) {
        // The supply is kept by default: its standing charge alone, and no gas burned.
        expect(system.gas!.amount).toBe(0);
        expect(system.gas!.carbonKg).toBe(0);
        expect(system.gas!.monthlyCostPence).toEqual(baseline.gas!.monthlyStandingChargePence);
        expect(system.gas!.costPence).toBeCloseTo(
          baseline.gas!.monthlyStandingChargePence.reduce((total, pence) => total + pence, 0),
          6,
        );
      } else {
        expect(system.gas).toEqual(baseline.gas);
      }
    }
  });

  describe("with a gas hob", () => {
    const home = (devices: Partial<DeviceSelection>, electricCooking: boolean) => {
      const base = testHousehold({
        solar: false,
        battery: false,
        heatPump: false,
        ev: false,
        ...devices,
      });
      const { cooking } = base.applianceLoad;
      const household = {
        ...base,
        electricCooking,
        applianceLoad: {
          ...base.applianceLoad,
          cooking: { ...cooking, today: "mixed" as const },
        },
      };
      const accounts = account(
        simulate(household, conditions, new SelfConsumptionStrategy()),
        conditions,
      );
      return compareWithBaseline(
        household,
        accounts,
        { ...CONFIG, disconnectGas: true },
        conditions,
      );
    };

    it("counts the gas cooked with in the baseline", () => {
      const { baseline } = home({}, false);
      const boilerKWh = baseline.gas!.monthlyBoilerKWh.reduce((sum, kWh) => sum + kWh, 0);
      expect(baseline.gas!.amount - boilerKWh).toBeCloseTo((350 * conditions.steps) / 17_520, 6);
      expectTotalsAddUp(baseline);
    });

    it("keeps the gas supply of a heat pump home that still cooks with gas", () => {
      const { system } = home({ heatPump: true }, false);
      expect(system.gas!.amount).toBeCloseTo((350 * conditions.steps) / 17_520, 6);
      expect(system.gas!.heatDeliveredKWh).toBe(0);
      expect(system.gas!.costPence).toBeGreaterThan(
        system.gas!.monthlyStandingChargePence.reduce((sum, pence) => sum + pence, 0),
      );
      expectTotalsAddUp(system);
    });

    it("lets a heat pump home disconnect once it cooks with electricity", () => {
      expect(home({ heatPump: true }, true).system.gas).toBeNull();
    });

    it("leaves only the boiler on gas when cooking alone switches", () => {
      const { baseline, system } = home({}, true);
      expect(system.gas!.monthlyAmount).toEqual(baseline.gas!.monthlyBoilerKWh);
      expect(system.electricity.amount - baseline.electricity.amount).toBeCloseTo(
        (200 * conditions.steps) / 17_520,
        0,
      );
    });
  });

  it("drops the gas standing charge when a heat pump home disconnects", () => {
    const household = testHousehold({ solar: false, battery: false, heatPump: true, ev: false });
    const accounts = account(
      simulate(household, conditions, new SelfConsumptionStrategy()),
      conditions,
    );
    const kept = compareWithBaseline(household, accounts, CONFIG, conditions);
    const cut = compareWithBaseline(
      household,
      accounts,
      { ...CONFIG, disconnectGas: true },
      conditions,
    );
    expect(cut.system.gas).toBeNull();
    expect(cut.savingPence - kept.savingPence).toBeCloseTo(kept.system.gas!.costPence, 6);
    expectTotalsAddUp(cut.system);
  });

  it("prices gas and petrol again from the fuel burned, as a comparison at those prices would", () => {
    const household = testHousehold({ solar: true, battery: false, heatPump: true, ev: false });
    const accounts = account(
      simulate(household, conditions, new SelfConsumptionStrategy()),
      conditions,
    );
    const prices = {
      gasPencePerKWh: 7,
      gasStandingChargePencePerDay: 35,
      scrapGasStandingCharge: true,
      petrolPencePerLitre: 140,
      typicalGasKWhPerYear: 11_500,
    };
    const repriced = repriceComparison(
      compareWithBaseline(household, accounts, CONFIG, conditions),
      prices,
    );
    const direct = compareWithBaseline(
      household,
      accounts,
      { ...CONFIG, fossil: { ...CONFIG.fossil, prices } },
      conditions,
    );
    expect(repriced.savingPence).toBeCloseTo(direct.savingPence, 6);
    expect(repriced.baseline.totalCostPence).toBeCloseTo(direct.baseline.totalCostPence, 6);
    expect(repriced.baseline.gas!.monthlyCostPence).toEqual(
      direct.baseline.gas!.monthlyCostPence.map((pence) => expect.closeTo(pence, 6)),
    );
    expectTotalsAddUp(repriced.system);
    expectTotalsAddUp(repriced.baseline);
  });

  it("leaves petrol out of both when driving is not counted", () => {
    const household = testHousehold({ solar: true, battery: false, heatPump: true, ev: false });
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
        monthlyAmount: monthly.map((month) => month.gridImportKWh),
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
