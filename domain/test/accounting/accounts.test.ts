import { describe, expect, it } from "vite-plus/test";
import { account } from "../../src/accounting/accounts.ts";
import { TimeOfUseStrategy } from "../../src/control/time-of-use.ts";
import { simulate } from "../../src/simulation/engine.ts";
import { defaultHousehold } from "../../src/simulation/household.ts";
import { ALL_DEVICES, fixtureConditions } from "../fixtures.ts";

const conditions = fixtureConditions("time-of-use");
const record = simulate(defaultHousehold(ALL_DEVICES), conditions, new TimeOfUseStrategy());
const { monthly, annual } = account(record, conditions);
const sum = (series: Float32Array) => series.reduce((total, value) => total + value, 0);

describe("accounting", () => {
  it("has twelve months that add up to the year", () => {
    expect(monthly.length).toBe(12);
    for (const key of Object.keys(annual) as (keyof typeof annual)[]) {
      expect(monthly.reduce((total, month) => total + month[key], 0)).toBeCloseTo(annual[key], 3);
    }
  });

  it("matches the record's energy totals", () => {
    expect(annual.gridImportKWh).toBeCloseTo(sum(record.gridImportKWh), 0);
    expect(annual.gridExportKWh).toBeCloseTo(sum(record.gridExportKWh), 0);
    expect(annual.solarKWh).toBeCloseTo(sum(record.solarKWh), 0);
    expect(annual.evKWh).toBeCloseTo(sum(record.evChargeKWh), 0);
  });

  it("charges the standing charge once per day", () => {
    expect(annual.standingChargePence).toBe(365 * 55);
    expect(monthly[1]!.standingChargePence).toBe(28 * 55);
  });

  it("nets import cost and standing charge against export credit", () => {
    expect(annual.netCostPence).toBeCloseTo(
      annual.importCostPence + annual.standingChargePence - annual.exportCreditPence,
      3,
    );
  });

  it("counts carbon only on imports", () => {
    let grams = 0;
    for (let step = 0; step < conditions.steps; step++)
      grams += record.gridImportKWh[step]! * conditions.carbonGPerKWh[step]!;
    expect(annual.carbonKg).toBeCloseTo(grams / 1000, 1);
  });

  it("never counts more self-consumed solar than was generated", () => {
    for (const month of monthly)
      expect(month.selfConsumedSolarKWh).toBeLessThanOrEqual(month.solarKWh + 1e-6);
  });
});
