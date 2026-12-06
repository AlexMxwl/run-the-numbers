import { STEPS_PER_DAY, monthOfStep, type Conditions } from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_REQUEST,
  createSyntheticProvider,
  generateSyntheticConditions,
} from "../../src/synthetic/index.ts";
import type { TariffKind } from "../../src/provider.ts";

const request = (tariff: TariffKind, year = 2025) => ({ ...DEFAULT_REQUEST, year, tariff });
const sum = (a: Float32Array) => a.reduce((s, x) => s + x, 0);
const mean = (a: Float32Array) => sum(a) / a.length;
/** Mean of the values in month `month` (0 = January). */
const monthlyMean = (a: Float32Array, months: Uint8Array, month: number) => {
  let total = 0;
  let count = 0;
  for (let t = 0; t < a.length; t++) {
    if (months[t] === month) {
      total += a[t]!;
      count++;
    }
  }
  return total / count;
};
/** Mean of the values in half-hour slots [from, to) of every day. */
const slotMean = (a: Float32Array, from: number, to: number) => {
  let total = 0;
  let count = 0;
  for (let t = 0; t < a.length; t++) {
    const slot = t % STEPS_PER_DAY;
    if (slot >= from && slot < to) {
      total += a[t]!;
      count++;
    }
  }
  return total / count;
};

const SERIES = [
  "temperatureC",
  "irradianceWm2",
  "carbonGPerKWh",
  "importPencePerKWh",
  "exportPencePerKWh",
] as const satisfies readonly (keyof Conditions)[];

describe("synthetic conditions", () => {
  const conditions = generateSyntheticConditions(request("dynamic"), { seed: 1 });
  const months = monthOfStep(2025);

  it("covers every half-hour of the year", () => {
    expect(conditions.steps).toBe(17_520);
    for (const key of SERIES) expect(conditions[key].length).toBe(17_520);
    const leap = generateSyntheticConditions(request("flat", 2024), { seed: 1 });
    expect(leap.temperatureC.length).toBe(17_568);
  });

  it("is identical for the same seed and different for another seed", () => {
    const again = generateSyntheticConditions(request("dynamic"), { seed: 1 });
    const other = generateSyntheticConditions(request("dynamic"), { seed: 2 });
    for (const key of SERIES) expect(again[key]).toEqual(conditions[key]);
    expect(other.temperatureC).not.toEqual(conditions.temperatureC);
  });

  it("contains only finite numbers", () => {
    for (const key of SERIES) expect(conditions[key].every(Number.isFinite)).toBe(true);
  });

  describe("temperature", () => {
    it("averages about 10 °C and stays within a UK-like range", () => {
      expect(mean(conditions.temperatureC)).toBeGreaterThan(9);
      expect(mean(conditions.temperatureC)).toBeLessThan(11);
      expect(Math.min(...conditions.temperatureC)).toBeGreaterThan(-15);
      expect(Math.max(...conditions.temperatureC)).toBeLessThan(35);
    });

    it("is colder in January than July, and colder at dawn than mid-afternoon", () => {
      const t = conditions.temperatureC;
      expect(monthlyMean(t, months, 0)).toBeLessThan(monthlyMean(t, months, 6) - 8);
      expect(slotMean(t, 8, 12)).toBeLessThan(slotMean(t, 28, 32));
    });
  });

  describe("irradiance", () => {
    it("is zero at midnight every day", () => {
      for (let day = 0; day < 365; day++)
        expect(conditions.irradianceWm2[day * STEPS_PER_DAY]).toBe(0);
    });

    it("never exceeds about 1,100 W/m² or goes negative", () => {
      expect(Math.min(...conditions.irradianceWm2)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...conditions.irradianceWm2)).toBeLessThan(1_100);
    });

    it("totals a plausible UK annual figure and is higher in June than December", () => {
      const annualKWhPerM2 = (sum(conditions.irradianceWm2) * 0.5) / 1_000;
      expect(annualKWhPerM2).toBeGreaterThan(850);
      expect(annualKWhPerM2).toBeLessThan(1_300);
      const i = conditions.irradianceWm2;
      expect(monthlyMean(i, months, 5)).toBeGreaterThan(3 * monthlyMean(i, months, 11));
    });
  });

  describe("carbon intensity", () => {
    it("averages 150 gCO2/kWh within 30 to 350", () => {
      expect(mean(conditions.carbonGPerKWh)).toBeGreaterThan(140);
      expect(mean(conditions.carbonGPerKWh)).toBeLessThan(160);
      expect(Math.min(...conditions.carbonGPerKWh)).toBeGreaterThanOrEqual(30);
      expect(Math.max(...conditions.carbonGPerKWh)).toBeLessThanOrEqual(350);
    });

    it("is higher in the early evening than at midday, and higher in winter than summer", () => {
      const c = conditions.carbonGPerKWh;
      expect(slotMean(c, 34, 38)).toBeGreaterThan(slotMean(c, 22, 28));
      expect(monthlyMean(c, months, 0)).toBeGreaterThan(monthlyMean(c, months, 6));
    });
  });

  describe("tariffs", () => {
    it("charges one price all year on the flat tariff", () => {
      const flat = generateSyntheticConditions(request("flat"), { seed: 1 });
      expect(new Set(flat.importPencePerKWh)).toEqual(new Set([25]));
      expect(new Set(flat.exportPencePerKWh)).toEqual(new Set([15]));
      expect(flat.standingChargePencePerDay).toBe(55);
    });

    it("is cheap from 23:30 to 05:30 on the time-of-use tariff", () => {
      const tou = generateSyntheticConditions(request("time-of-use"), { seed: 1 });
      const day = 100 * STEPS_PER_DAY;
      expect(tou.importPencePerKWh[day + 47]).toBe(7); // 23:30
      expect(tou.importPencePerKWh[day]).toBe(7); // 00:00
      expect(tou.importPencePerKWh[day + 10]).toBe(7); // 05:00
      expect(tou.importPencePerKWh[day + 11]).toBe(30); // 05:30
      expect(tou.importPencePerKWh[day + 24]).toBe(30); // 12:00
      expect(tou.importPencePerKWh[day + 46]).toBe(30); // 23:00
    });

    it("averages 22p on the dynamic tariff, with a 16:00 to 19:00 peak", () => {
      const imports = conditions.importPencePerKWh;
      expect(mean(imports)).toBeCloseTo(22, 1);
      expect(slotMean(imports, 32, 38)).toBeGreaterThan(mean(imports) + 5);
    });

    it("never pays a negative export price and never pays more for export than import", () => {
      for (let t = 0; t < conditions.steps; t++) {
        expect(conditions.exportPencePerKWh[t]).toBeGreaterThanOrEqual(0);
        expect(conditions.exportPencePerKWh[t]).toBeLessThanOrEqual(
          Math.max(0, conditions.importPencePerKWh[t]!),
        );
      }
    });
  });

  it("serves the same data through the ConditionsProvider interface", async () => {
    const provider = createSyntheticProvider({ seed: 1 });
    const fromProvider = await provider.getConditions(request("dynamic"));
    expect(fromProvider.carbonGPerKWh).toEqual(conditions.carbonGPerKWh);
  });
});
