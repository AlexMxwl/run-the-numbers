import { describe, expect, it } from "vite-plus/test";
import { account } from "#src/accounting/accounts.ts";
import { compareWithBaseline } from "#src/baseline/comparison.ts";
import { SelfConsumptionStrategy } from "#src/control/self-consumption.ts";
import {
  marginalAccounts,
  marginalCarbonFactors,
  marginalComparison,
  marginalIntensity,
} from "#src/economics/marginal-carbon.ts";
import { simulate } from "#src/simulation/engine.ts";
import { smoothYear } from "../test-conditions.ts";
import { TEST_EV, TEST_FOSSIL, TEST_HEATING, testHousehold } from "../test-household.ts";
const DATA = { firstYear: 2027, intensity: [200, 100, 50] };

describe("marginal intensity", () => {
  it("is the year's own, and the nearest year's outside the data", () => {
    expect([2020, 2027, 2028, 2029, 2060].map((year) => marginalIntensity(DATA, year))).toEqual([
      200, 200, 100, 50, 50,
    ]);
  });

  it("gives each year's factor on the first", () => {
    expect(marginalCarbonFactors(DATA, 2027, 4)).toEqual([1, 0.5, 0.25, 0.25]);
  });

  it("says when there is no data", () => {
    expect(() => marginalIntensity({ firstYear: 2027, intensity: [] }, 2027)).toThrow(RangeError);
  });
});

describe("counting a run at the margin", () => {
  const G = 200;
  const conditions = smoothYear("time-of-use");
  const count = (devices: Parameters<typeof testHousehold>[0]) => {
    const household = testHousehold(devices);
    const accounts = account(
      simulate(household, conditions, new SelfConsumptionStrategy()),
      conditions,
    );
    const average = compareWithBaseline(
      household,
      accounts,
      {
        building: TEST_HEATING.building,
        hotWater: TEST_HEATING.hotWater,
        weekdayKm: TEST_EV.weekdayKm,
        fossil: TEST_FOSSIL,
      },
      conditions,
    );
    const counted = marginalAccounts(accounts, G);
    return { accounts, average, counted, comparison: marginalComparison(average, counted, G) };
  };
  const solar = count({ solar: true, battery: false, heatPump: false, ev: false });

  it("credits exports at the intensity imports are charged at", () => {
    const { annual } = solar.counted;
    expect(annual.gridExportKWh).toBeGreaterThan(0);
    expect(annual.exportCarbonCreditKg).toBeCloseTo(annual.gridExportKWh * 0.2, 6);
    expect(annual.carbonKg).toBeCloseTo((annual.gridImportKWh - annual.gridExportKWh) * 0.2, 6);
  });

  it("saves the same for solar used at home as for solar exported", () => {
    const avoidedKWh =
      solar.comparison.baseline.electricity.amount - solar.counted.annual.gridImportKWh;
    expect(solar.comparison.carbonSavedKg).toBeCloseTo(
      (avoidedKWh + solar.counted.annual.gridExportKWh) * 0.2,
      6,
    );
  });

  it("gives no credit under average accounting, and leaves those figures as they were", () => {
    expect(solar.accounts.annual.exportCarbonCreditKg).toBe(0);
    expect(solar.average.system.electricity.carbonKg).toBe(solar.accounts.annual.carbonKg);
  });

  it("adds the months up to the year", () => {
    const sum = solar.counted.monthly.reduce((total, month) => total + month.carbonKg, 0);
    expect(sum).toBeCloseTo(solar.counted.annual.carbonKg, 6);
    expect(solar.comparison.system.electricity.carbonKg).toBeCloseTo(sum, 6);
  });

  it("charges a heat pump and an EV for what they import, and leaves gas and petrol alone", () => {
    const { counted, comparison, average } = count({
      solar: false,
      battery: false,
      heatPump: true,
      ev: true,
    });
    const { annual } = counted;
    expect(annual.heatImportCarbonKg).toBeCloseTo(annual.heatImportKWh * 0.2, 6);
    expect(annual.evImportCarbonKg).toBeCloseTo(annual.evImportKWh * 0.2, 6);
    expect(comparison.baseline.gas).toEqual(average.baseline.gas);
    expect(comparison.baseline.petrol).toEqual(average.baseline.petrol);
    expect(comparison.savingPence).toBe(average.savingPence);
  });
});
