import { describe, expect, it } from "vite-plus/test";
import { TARIFF_KINDS, TARIFF_REQUIRES, canTakeTariff } from "#src/provider.ts";
import { dailyRates, scaleToCap, slotOfTime, timeOfUseTariff } from "#src/synthetic/tariffs.ts";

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

  it("prices export by its own bands when the tariff has them", () => {
    const tariff = timeOfUseTariff(96, {
      bands: [
        { start: "00:00", pencePerKWh: 10 },
        { start: "16:00", pencePerKWh: 30 },
      ],
      exportBands: [
        { start: "00:00", pencePerKWh: 5 },
        { start: "16:00", pencePerKWh: 25 },
      ],
      standingChargePencePerDay: 55,
    });
    expect(tariff.exportPencePerKWh[48 + 31]).toBe(5);
    expect(tariff.exportPencePerKWh[48 + 32]).toBe(25);
    expect(tariff.importPencePerKWh[48 + 32]).toBe(30);
  });
});

describe("which homes can take each tariff", () => {
  const none = { solar: false, battery: false, heatPump: false, ev: false };

  it("offers the flat and Economy 7 tariffs to any home", () => {
    for (const tariff of ["flat", "economy-7"] as const) {
      expect(canTakeTariff(tariff, none)).toBe(true);
    }
  });

  it.each([
    ["dynamic", "battery"],
    ["ev", "ev"],
    ["heat-pump", "heatPump"],
    ["solar", "solar"],
  ] as const)("offers the %s tariff only to homes with a %s", (tariff, device) => {
    expect(canTakeTariff(tariff, none)).toBe(false);
    expect(canTakeTariff(tariff, { ...none, [device]: true })).toBe(true);
    // Any other device alone is not enough.
    for (const other of TARIFF_KINDS) {
      const otherDevice = TARIFF_REQUIRES[other];
      if (otherDevice === null || otherDevice === device) continue;
      expect(canTakeTariff(tariff, { ...none, [otherDevice]: true })).toBe(false);
    }
  });
});

describe("scaling observed rates to the price cap", () => {
  const observed = [{ start: "00:00", pencePerKWh: 10.01 }];

  it("rounds what the home pays up, and what it is paid down", () => {
    expect(scaleToCap(observed, 20, 20, "up")).toEqual([{ start: "00:00", pencePerKWh: 10.1 }]);
    expect(scaleToCap(observed, 20, 20, "down")).toEqual([{ start: "00:00", pencePerKWh: 10 }]);
  });

  it("leaves a rate that is already a whole tenth of a penny alone", () => {
    for (let tenths = 1; tenths <= 500; tenths++) {
      const bands = [{ start: "00:00", pencePerKWh: tenths / 10 }];
      expect(scaleToCap(bands, 26.6, 26.6, "up")).toEqual(bands);
      expect(scaleToCap(bands, 26.6, 26.6, "down")).toEqual(bands);
    }
  });
});
