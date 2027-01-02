import { describe, expect, it } from "vite-plus/test";
import {
  account,
  consumptionKWh,
  solarShareOfLoads,
  solarSuppliedKWh,
} from "#src/accounting/accounts.ts";
import { TimeOfUseStrategy } from "#src/control/time-of-use.ts";
import { createRecord, simulate } from "#src/simulation/engine.ts";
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

  it("counts heating's and the EV's imports at the price and carbon of their own half-hours", () => {
    const heat = { kWh: 0, pence: 0, kg: 0 };
    const ev = { kWh: 0, pence: 0, kg: 0 };
    let batteryKWh = 0;
    let applianceKWh = 0;
    for (let step = 0; step < conditions.steps; step++) {
      const heatDrawn =
        record.heatingKWh[step]! + record.hotWaterKWh[step]! + record.legionellaKWh[step]!;
      const drawn =
        heatDrawn +
        record.evChargeKWh[step]! +
        record.applianceLoadKWh[step]! +
        record.batteryChargeKWh[step]!;
      // Nothing is imported beyond what the home and its battery draw, so no part is more than the whole.
      expect(record.gridImportKWh[step]!).toBeLessThanOrEqual(drawn + 1e-4);
      const share = drawn > 0 ? record.gridImportKWh[step]! / drawn : 0;
      for (const [part, kWh] of [
        [heat, heatDrawn * share],
        [ev, record.evChargeKWh[step]! * share],
      ] as const) {
        part.kWh += kWh;
        part.pence += kWh * conditions.importPencePerKWh[step]!;
        part.kg += (kWh * conditions.carbonGPerKWh[step]!) / 1000;
      }
      batteryKWh += record.batteryChargeKWh[step]! * share;
      applianceKWh += record.applianceLoadKWh[step]! * share;
    }
    expect(annual.heatImportKWh).toBeGreaterThan(0);
    expect(annual.heatImportKWh).toBeCloseTo(heat.kWh, 3);
    expect(annual.heatImportCostPence).toBeCloseTo(heat.pence, 2);
    expect(annual.heatImportCarbonKg).toBeCloseTo(heat.kg, 3);
    expect(annual.evImportKWh).toBeGreaterThan(0);
    expect(annual.evImportKWh).toBeCloseTo(ev.kWh, 3);
    expect(annual.evImportCostPence).toBeCloseTo(ev.pence, 2);
    expect(annual.evImportCarbonKg).toBeCloseTo(ev.kg, 3);
    expect(annual.evImportKWh).toBeLessThanOrEqual(annual.evKWh);
    expect(annual.batteryImportKWh).toBeGreaterThan(0);
    expect(annual.batteryImportKWh).toBeCloseTo(batteryKWh, 3);
    expect(heat.kWh + ev.kWh + batteryKWh + applianceKWh).toBeCloseTo(annual.gridImportKWh, 1);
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

  it("splits the imports by the tariff's prices, cheapest first", () => {
    const { importBands: priceBands } = account(record, conditions);
    const prices = [...new Set(conditions.importPencePerKWh)].sort((a, b) => a - b);
    expect(prices.length).toBeGreaterThan(1);
    expect(priceBands.map((band) => band.fromPencePerKWh)).toEqual(prices);
    expect(priceBands.map((band) => band.toPencePerKWh)).toEqual(prices);
    monthly.forEach((month, index) => {
      const total = (of: (band: (typeof priceBands)[number]) => readonly number[]) =>
        priceBands.reduce((sum, band) => sum + of(band)[index]!, 0);
      expect(total((band) => band.monthlyKWh)).toBeCloseTo(month.gridImportKWh, 6);
      expect(total((band) => band.monthlyPence)).toBeCloseTo(month.importCostPence, 6);
    });
  });

  it("splits the exports by the tariff's export prices, lowest first", () => {
    const exportPencePerKWh = conditions.exportPencePerKWh.map((_, step) => [5, 20, 12][step % 3]!);
    const accounts = account(record, { ...conditions, exportPencePerKWh });
    expect(accounts.exportBands.map((band) => band.fromPencePerKWh)).toEqual([5, 12, 20]);
    expect(accounts.annual.exportCreditPence).toBeGreaterThan(0);
    accounts.monthly.forEach((month, index) => {
      const total = (key: "monthlyKWh" | "monthlyPence") =>
        accounts.exportBands.reduce((sum, band) => sum + band[key][index]!, 0);
      expect(total("monthlyKWh")).toBeCloseTo(month.gridExportKWh, 6);
      expect(total("monthlyPence")).toBeCloseTo(month.exportCreditPence, 6);
    });
  });

  describe("with other prices", () => {
    const priced = (price: (step: number) => number) => {
      const importPencePerKWh = conditions.importPencePerKWh.map((_, step) => price(step));
      return {
        importPencePerKWh,
        ...account(record, { ...conditions, importPencePerKWh }),
      };
    };

    it("has no price bands for one price", () => {
      expect(priced(() => 25).importBands).toEqual([]);
    });

    it("splits a price that changes every half-hour into equal thirds of its range", () => {
      const dynamic = priced((step) => 10 + (30 * step) / (conditions.steps - 1));
      const edges = dynamic.importBands.map((band) => [band.fromPencePerKWh, band.toPencePerKWh]);
      expect(edges.length).toBe(3);
      [
        [10, 20],
        [20, 30],
        [30, 40],
      ].forEach(([from, to], index) => {
        expect(edges[index]![0]).toBeCloseTo(from!, 4);
        expect(edges[index]![1]).toBeCloseTo(to!, 4);
      });
      const imported = [0, 0, 0];
      dynamic.importPencePerKWh.forEach((price, step) => {
        imported[price < 20 ? 0 : price < 30 ? 1 : 2]! += record.gridImportKWh[step]!;
      });
      dynamic.importBands.forEach((band, index) => {
        const kWh = band.monthlyKWh.reduce((total, month) => total + month, 0);
        expect(kWh).toBeCloseTo(imported[index]!, 3);
      });
      dynamic.monthly.forEach((month, index) => {
        const pence = dynamic.importBands.reduce(
          (total, band) => total + band.monthlyPence[index]!,
          0,
        );
        expect(pence).toBeCloseTo(month.importCostPence, 6);
      });
    });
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

  it.each(["ac", "dc"] as const)(
    "balances solar and imports with use, exports and what a battery (%s) loses and holds",
    (coupling) => {
      const year = simulate(
        testHousehold(ALL_DEVICES, coupling),
        conditions,
        new TimeOfUseStrategy(),
      );
      const totals = account(year, conditions).annual;
      const stored =
        sum(year.batteryChargeKWh) + sum(year.solarToBatteryKWh) - sum(year.batteryDischargeKWh);
      expect(stored).toBeGreaterThan(0);
      expect(totals.solarToBatteryKWh > 0).toBe(coupling === "dc");
      expect(solarSuppliedKWh(totals) + totals.gridImportKWh).toBeCloseTo(
        consumptionKWh(totals) + totals.gridExportKWh + stored,
        0,
      );
    },
  );

  it("counts as the battery's only the exports beyond the solar of the same half-hour", () => {
    let batteryKWh = 0;
    for (let step = 0; step < conditions.steps; step++)
      batteryKWh += Math.max(0, record.gridExportKWh[step]! - record.solarKWh[step]!);
    expect(annual.batteryExportKWh).toBeCloseTo(batteryKWh, 6);
    expect(annual.gridExportKWh - annual.batteryExportKWh).toBeCloseTo(
      annual.solarKWh - annual.selfConsumedSolarKWh,
      6,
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
