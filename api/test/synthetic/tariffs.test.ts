import { describe, expect, it } from "vite-plus/test";
import { dailyRates, slotOfTime, timeOfUseTariff } from "../../src/synthetic/tariffs.ts";

describe("time-of-use tariffs", () => {
  it("converts times to half-hour slots", () => {
    expect(slotOfTime("00:00")).toBe(0);
    expect(slotOfTime("07:30")).toBe(15);
    expect(slotOfTime("23:30")).toBe(47);
  });

  it("rejects times that are not on a half-hour boundary", () => {
    for (const time of ["7:30", "07:15", "24:00", "noon"])
      expect(() => slotOfTime(time)).toThrow(RangeError);
  });

  it("supports a three-rate tariff", () => {
    const rates = dailyRates([
      { start: "00:00", pencePerKWh: 25 },
      { start: "04:00", pencePerKWh: 12 },
      { start: "07:00", pencePerKWh: 25 },
      { start: "16:00", pencePerKWh: 38 },
      { start: "19:00", pencePerKWh: 25 },
    ]);
    expect(rates[slotOfTime("03:30")]).toBe(25);
    expect(rates[slotOfTime("04:00")]).toBe(12);
    expect(rates[slotOfTime("06:30")]).toBe(12);
    expect(rates[slotOfTime("07:00")]).toBe(25);
    expect(rates[slotOfTime("16:00")]).toBe(38);
    expect(rates[slotOfTime("18:30")]).toBe(38);
    expect(rates[slotOfTime("19:00")]).toBe(25);
    expect(new Set(rates)).toEqual(new Set([12, 25, 38]));
  });

  it("wraps the last band past midnight, whatever order the bands are given in", () => {
    const rates = dailyRates([
      { start: "23:30", pencePerKWh: 7 },
      { start: "05:30", pencePerKWh: 30 },
    ]);
    expect(rates[slotOfTime("00:00")]).toBe(7);
    expect(rates[slotOfTime("05:00")]).toBe(7);
    expect(rates[slotOfTime("05:30")]).toBe(30);
    expect(rates[slotOfTime("23:00")]).toBe(30);
    expect(rates[slotOfTime("23:30")]).toBe(7);
  });

  it("treats a single band as a flat rate", () => {
    expect(new Set(dailyRates([{ start: "12:00", pencePerKWh: 20 }]))).toEqual(new Set([20]));
  });

  it("rejects no bands, or two bands starting at the same time", () => {
    expect(() => dailyRates([])).toThrow(RangeError);
    expect(() =>
      dailyRates([
        { start: "07:00", pencePerKWh: 10 },
        { start: "07:00", pencePerKWh: 20 },
      ]),
    ).toThrow(RangeError);
  });

  it("repeats the daily pattern for every day of the year", () => {
    const tariff = timeOfUseTariff(17_520, {
      bands: [
        { start: "00:00", pencePerKWh: 10 },
        { start: "12:00", pencePerKWh: 20 },
      ],
      exportPencePerKWh: 15,
      standingChargePencePerDay: 55,
    });
    expect(tariff.importPencePerKWh[364 * 48 + 23]).toBe(10);
    expect(tariff.importPencePerKWh[364 * 48 + 24]).toBe(20);
  });
});
