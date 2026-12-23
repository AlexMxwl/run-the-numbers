import { STEPS_PER_DAY, monthOfStep, type Conditions } from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_FLAT_TARIFF,
  DEFAULT_REQUEST,
  createSyntheticProvider,
  generateSyntheticConditions,
} from "#src/synthetic/index.ts";
import type { TariffKind } from "#src/provider.ts";

const request = (tariff: TariffKind, year = 2025) => ({ ...DEFAULT_REQUEST, year, tariff });
const sum = (series: Float32Array) => series.reduce((total, value) => total + value, 0);
const mean = (series: Float32Array) => sum(series) / series.length;
/** Mean of the values in month `month` (0 = January). */
const monthlyMean = (series: Float32Array, months: Uint8Array, month: number) => {
  let total = 0;
  let count = 0;
  for (let step = 0; step < series.length; step++) {
    if (months[step] === month) {
      total += series[step]!;
      count++;
    }
  }
  return total / count;
};
/** Mean of the values in half-hour slots [from, to) of every day. */
const slotMean = (series: Float32Array, from: number, to: number) => {
  let total = 0;
  let count = 0;
  for (let step = 0; step < series.length; step++) {
    const slot = step % STEPS_PER_DAY;
    if (slot >= from && slot < to) {
      total += series[step]!;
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
      expect(Math.min(...conditions.temperatureC)).toBeGreaterThan(-19.6);
      expect(Math.max(...conditions.temperatureC)).toBeLessThan(40.3);
    });

    it("is colder in January than July, and colder at dawn than mid-afternoon", () => {
      const temperature = conditions.temperatureC;
      expect(monthlyMean(temperature, months, 0)).toBeLessThan(
        monthlyMean(temperature, months, 6) - 8,
      );
      expect(slotMean(temperature, 8, 12)).toBeLessThan(slotMean(temperature, 28, 32));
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
      const irradiance = conditions.irradianceWm2;
      expect(monthlyMean(irradiance, months, 5)).toBeGreaterThan(
        3 * monthlyMean(irradiance, months, 11),
      );
    });
  });

  describe("carbon intensity", () => {
    it("averages 150 gCO2e/kWh within 30 to 350", () => {
      expect(mean(conditions.carbonGPerKWh)).toBeGreaterThan(140);
      expect(mean(conditions.carbonGPerKWh)).toBeLessThan(160);
      expect(Math.min(...conditions.carbonGPerKWh)).toBeGreaterThanOrEqual(30);
      expect(Math.max(...conditions.carbonGPerKWh)).toBeLessThanOrEqual(350);
    });

    it("is higher in the early evening than at midday, and higher in winter than summer", () => {
      const carbon = conditions.carbonGPerKWh;
      expect(slotMean(carbon, 34, 38)).toBeGreaterThan(slotMean(carbon, 22, 28));
      expect(monthlyMean(carbon, months, 0)).toBeGreaterThan(monthlyMean(carbon, months, 6));
    });
  });

  describe("tariffs", () => {
    it("charges one price all year on the flat tariff", () => {
      const flat = generateSyntheticConditions(request("flat"), { seed: 1 });
      // Float32 storage rounds the prices, so compare after the same rounding.
      expect(new Set(flat.importPencePerKWh)).toEqual(
        new Set([Math.fround(DEFAULT_FLAT_TARIFF.importPencePerKWh)]),
      );
      expect(new Set(flat.exportPencePerKWh)).toEqual(
        new Set([Math.fround(DEFAULT_FLAT_TARIFF.exportPencePerKWh)]),
      );
      expect(flat.standingChargePencePerDay).toBe(DEFAULT_FLAT_TARIFF.standingChargePencePerDay);
    });

    it("charges a night rate from midnight to 07:00 on Economy 7", () => {
      const e7 = generateSyntheticConditions(request("economy-7"), { seed: 1 });
      const day = 100 * STEPS_PER_DAY;
      const at = (slot: number) => e7.importPencePerKWh[day + slot]!;
      for (const slot of [0, 7, 13]) expect(at(slot)).toBeCloseTo(17.2, 4);
      for (const slot of [14, 32, 47]) expect(at(slot)).toBeCloseTo(40.7, 4);
    });

    it("follows the shape of Octopus Flux on the solar tariff, export included", () => {
      const solar = generateSyntheticConditions(request("solar"), { seed: 1 });
      const day = 100 * STEPS_PER_DAY;
      const imports = (slot: number) => solar.importPencePerKWh[day + slot]!;
      const exports = (slot: number) => solar.exportPencePerKWh[day + slot]!;
      // Cheap 02:00 to 05:00, expensive 16:00 to 19:00, the day rate otherwise.
      for (const slot of [4, 9]) {
        expect(imports(slot)).toBeCloseTo(19.9, 4);
        expect(exports(slot)).toBeCloseTo(5.8, 4);
      }
      for (const slot of [32, 37]) {
        expect(imports(slot)).toBeCloseTo(46, 4);
        expect(exports(slot)).toBeCloseTo(37.2, 4);
      }
      for (const slot of [0, 3, 10, 31, 38, 47]) {
        expect(imports(slot)).toBeCloseTo(33, 4);
        expect(exports(slot)).toBeCloseTo(13.6, 4);
      }
    });

    it("follows the shape of a heat pump tariff on the heat pump tariff", () => {
      const tou = generateSyntheticConditions(request("heat-pump"), { seed: 1 });
      const day = 100 * STEPS_PER_DAY;
      const at = (slot: number) => tou.importPencePerKWh[day + slot]!;
      // Cheap 04:00 to 07:00, 13:00 to 16:00 and 22:00 to midnight.
      for (const slot of [8, 13, 26, 31, 44, 47]) expect(at(slot)).toBeCloseTo(18.5, 4);
      // Expensive 16:00 to 19:00.
      for (const slot of [32, 37]) expect(at(slot)).toBeCloseTo(66.1, 4);
      // The day rate the rest of the time.
      for (const slot of [0, 7, 14, 25, 38, 43]) expect(at(slot)).toBeCloseTo(42.5, 4);
    });

    it("averages the price cap on the dynamic tariff, with a 16:00 to 19:00 peak", () => {
      const imports = conditions.importPencePerKWh;
      expect(mean(imports)).toBeCloseTo(32.69, 1);
      expect(slotMean(imports, 32, 38)).toBeGreaterThan(mean(imports) + 5);
    });

    it("never pays a negative export price and never pays more for export than import", () => {
      for (let step = 0; step < conditions.steps; step++) {
        expect(conditions.exportPencePerKWh[step]).toBeGreaterThanOrEqual(0);
        expect(conditions.exportPencePerKWh[step]).toBeLessThanOrEqual(
          Math.max(0, conditions.importPencePerKWh[step]!),
        );
      }
    });
  });

  describe("from one seed to the next", () => {
    // Forty years of weather: enough to see the spread, quick enough to test.
    const years = Array.from({ length: 40 }, (_, i) =>
      generateSyntheticConditions(request("flat"), { seed: i + 1 }),
    );
    const heatingDegreeDays = (temperature: Float32Array) =>
      temperature.reduce((total, value) => total + Math.max(0, 15.5 - value) / STEPS_PER_DAY, 0);
    /** Longest run of days whose maximum is at or above `threshold`. */
    const longestRunAtOrAbove = (temperature: Float32Array, threshold: number) => {
      let longest = 0;
      let run = 0;
      for (let day = 0; day < temperature.length / STEPS_PER_DAY; day++) {
        const today = temperature.subarray(day * STEPS_PER_DAY, (day + 1) * STEPS_PER_DAY);
        run = Math.max(...today) >= threshold ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
      return longest;
    };

    it("never goes beyond UK temperature records", () => {
      for (const year of years) {
        expect(Math.max(...year.temperatureC)).toBeLessThanOrEqual(40.3 + 1e-4);
        expect(Math.min(...year.temperatureC)).toBeGreaterThanOrEqual(-19.6 - 1e-4);
      }
    });

    it("includes heat waves and cold snaps in some years but not all", () => {
      const heatWaveYears = years.filter((year) => longestRunAtOrAbove(year.temperatureC, 27) >= 3);
      expect(heatWaveYears.length).toBeGreaterThan(5);
      expect(heatWaveYears.length).toBeLessThan(35);
      const severeColdYears = years.filter((year) => Math.min(...year.temperatureC) < -8);
      expect(severeColdYears.length).toBeGreaterThan(2);
      expect(severeColdYears.length).toBeLessThan(35);
    });

    it("needs a fifth more heating in the coldest year than the mildest, give or take", () => {
      const degreeDays = years.map((year) => heatingDegreeDays(year.temperatureC));
      const ratio = Math.max(...degreeDays) / Math.min(...degreeDays);
      expect(ratio).toBeGreaterThan(1.15);
      expect(ratio).toBeLessThan(1.6);
      const means = years.map((year) => mean(year.temperatureC));
      expect(Math.max(...means) - Math.min(...means)).toBeGreaterThan(1.2);
      expect(Math.max(...means) - Math.min(...means)).toBeLessThan(3.5);
    });

    it("has sunnier and duller years, within about a fifth of each other", () => {
      const totals = years.map((year) => sum(year.irradianceWm2));
      const ratio = Math.max(...totals) / Math.min(...totals);
      expect(ratio).toBeGreaterThan(1.1);
      expect(ratio).toBeLessThan(1.45);
    });
  });

  it("serves the same data through the ConditionsProvider interface", async () => {
    const provider = createSyntheticProvider({ seed: 1 });
    const fromProvider = await provider.getConditions(request("dynamic"));
    expect(fromProvider.carbonGPerKWh).toEqual(conditions.carbonGPerKWh);
  });
});
