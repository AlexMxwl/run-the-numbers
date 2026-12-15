import { describe, expect, it } from "vite-plus/test";
import {
  type BaselineConfig,
  TYPICAL_GAS_KWH_PER_YEAR,
  type WholeHomeTotals,
  compareWithBaseline,
  costWithoutGasStandingCharge,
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

  it("drops the gas standing charge when a heat pump home disconnects", () => {
    const household = defaultHousehold({ solar: false, battery: false, heatPump: true, ev: false });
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

  it("moves the gas standing charge onto the unit rate once it is scrapped", () => {
    const { comparison } = compare(allCombinations[0]!, conditions);
    const { baseline } = comparison;
    const gas = baseline.gas!;
    const standing = gas.monthlyStandingChargePence.reduce((total, pence) => total + pence, 0);
    expect(costWithoutGasStandingCharge(baseline)).toBeCloseTo(
      baseline.totalCostPence - standing + (gas.amount * standing) / TYPICAL_GAS_KWH_PER_YEAR,
      6,
    );
    // Only gas changes: a home with no gas supply pays the same.
    expect(costWithoutGasStandingCharge({ ...baseline, gas: null })).toBe(baseline.totalCostPence);
  });

  it("saves a heat pump home that keeps its gas supply the whole standing charge once it is scrapped", () => {
    const household = defaultHousehold({ solar: false, battery: false, heatPump: true, ev: false });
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
    const saving = (comparison: typeof kept) =>
      costWithoutGasStandingCharge(comparison.baseline) -
      costWithoutGasStandingCharge(comparison.system);
    // A supply kept for cooking burns no gas, so costs nothing once the charge is scrapped, and
    // disconnecting it saves nothing more.
    expect(costWithoutGasStandingCharge(kept.system)).toBeCloseTo(
      kept.system.electricity.costPence + (kept.system.petrol?.costPence ?? 0),
      6,
    );
    expect(saving(cut)).toBeCloseTo(saving(kept), 6);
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
