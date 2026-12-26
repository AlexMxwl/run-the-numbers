import { describe, expect, it } from "vite-plus/test";
import { account } from "#src/accounting/accounts.ts";
import { TimeOfUseStrategy } from "#src/control/time-of-use.ts";
import { simulate } from "#src/simulation/engine.ts";
import { ALL_DEVICES, smoothYear } from "../test-conditions.ts";
import { testHousehold } from "../test-household.ts";

const conditions = smoothYear("time-of-use");
const record = simulate(testHousehold(ALL_DEVICES), conditions, new TimeOfUseStrategy());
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

  it("counts the EV's imports at the price and carbon of the half-hours it charges in", () => {
    let kWh = 0;
    let pence = 0;
    let kg = 0;
    for (let step = 0; step < conditions.steps; step++) {
      const ev = record.evChargeKWh[step]!;
      const drawn =
        ev +
        record.applianceLoadKWh[step]! +
        record.heatingKWh[step]! +
        record.hotWaterKWh[step]! +
        record.legionellaKWh[step]! +
        record.batteryChargeKWh[step]!;
      // Nothing is drawn beyond what the home and its battery take, so no part is more than the whole.
      expect(record.gridImportKWh[step]!).toBeLessThanOrEqual(drawn + 1e-4);
      const imported = drawn > 0 ? (record.gridImportKWh[step]! * ev) / drawn : 0;
      kWh += imported;
      pence += imported * conditions.importPencePerKWh[step]!;
      kg += (imported * conditions.carbonGPerKWh[step]!) / 1000;
    }
    expect(annual.evImportKWh).toBeGreaterThan(0);
    expect(annual.evImportKWh).toBeCloseTo(kWh, 3);
    expect(annual.evImportCostPence).toBeCloseTo(pence, 2);
    expect(annual.evImportCarbonKg).toBeCloseTo(kg, 3);
    expect(annual.evImportKWh).toBeLessThanOrEqual(annual.evKWh);
  });

  it("gives an EV that charges in cheap hours a lower price than the home's average", () => {
    const evPrice = annual.evImportCostPence / annual.evImportKWh;
    const restPrice =
      (annual.importCostPence - annual.evImportCostPence) /
      (annual.gridImportKWh - annual.evImportKWh);
    expect(evPrice).toBeLessThan(restPrice);
  });

  it("imports nothing for an EV when there is none", () => {
    const without = simulate(
      testHousehold({ ...ALL_DEVICES, ev: false }),
      conditions,
      new TimeOfUseStrategy(),
    );
    const totals = account(without, conditions).annual;
    expect(totals.evImportKWh).toBe(0);
    expect(totals.evImportCostPence).toBe(0);
    expect(totals.evImportCarbonKg).toBe(0);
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
