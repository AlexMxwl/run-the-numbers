import { describe, expect, it } from "vite-plus/test";
import { account, solarShareOfLoads } from "#src/accounting/accounts.ts";
import { TimeOfUseStrategy } from "#src/control/time-of-use.ts";
import { createRecord, simulate } from "#src/simulation/engine.ts";
import { defaultHousehold } from "#src/simulation/household.ts";
import { ALL_DEVICES, smoothYear } from "../test-conditions.ts";

const conditions = smoothYear("time-of-use");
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

describe("the solar share of each step's load", () => {
  /** A step: solar, appliance load, battery charge and discharge (AC), DC solar into the battery, stored after. */
  type Step = [number, number, number, number, number, number];
  function shares(steps: readonly Step[]): number[] {
    const record = createRecord(steps.length);
    steps.forEach(([solar, load, charge, discharge, dcSolar, stored], step) => {
      record.solarKWh[step] = solar;
      record.applianceLoadKWh[step] = load;
      record.batteryChargeKWh[step] = charge;
      record.batteryDischargeKWh[step] = discharge;
      record.solarToBatteryKWh[step] = dcSolar;
      record.batteryStoredKWh[step] = stored;
    });
    return [...solarShareOfLoads(record, steps.length)].map(
      (share) => Math.round(share * 1000) / 1000,
    );
  }

  it("is solar's part of the load, the grid making up the rest", () => {
    expect(
      shares([
        [0, 1, 0, 0, 0, 0],
        [0.25, 1, 0, 0, 0, 0],
        [3, 1, 0, 0, 0, 0],
      ]),
    ).toEqual([0, 0.25, 1]);
  });

  it("gives back a battery's solar as the home's own, and its grid charge as the grid's", () => {
    // Reserve of 1 kWh; filled with 2 kWh of spare solar, then 2 kWh from the grid, then half of it used.
    expect(
      shares([
        [0, 0, 0, 0, 0, 1],
        [3, 1, 2, 0, 0, 3],
        [0, 0, 2, 0, 0, 5],
        [0, 2, 0, 2, 0, 3],
      ]),
    ).toEqual([0, 1, 0, 0.5]);
  });

  it("counts a DC battery's charge from the panels as solar", () => {
    expect(
      shares([
        [0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 2, 2],
        [0, 1, 0, 1, 0, 1],
      ]),
    ).toEqual([0, 0, 1]);
  });

  it("adds up, load by load, to the solar used at home", () => {
    expect(annual.applianceSelfSuppliedKWh).toBeGreaterThan(0);
    expect(annual.heatingSelfSuppliedKWh).toBeGreaterThan(0);
    expect(annual.heatSelfSuppliedKWh).toBeGreaterThan(annual.heatingSelfSuppliedKWh);
    expect(annual.heatDeliveredKWh).toBeCloseTo(sum(record.heatDeliveredKWh), 0);
  });
});
