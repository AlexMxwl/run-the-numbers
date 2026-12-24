import { describe, expect, it } from "vite-plus/test";
import { ApplianceLoad, type ApplianceLoadParams } from "#src/simulation/devices/appliance-load.ts";
import type { Cooker } from "#src/simulation/devices/cooking.ts";
import { TEST_APPLIANCE_LOAD } from "../../test-household.ts";

const STEPS = 17_520;
const sum = (series: Float32Array) => series.reduce((total, value) => total + value, 0);
const cookingOn = (today: Cooker): ApplianceLoadParams => ({
  ...TEST_APPLIANCE_LOAD,
  cooking: { ...TEST_APPLIANCE_LOAD.cooking, today },
});

describe("appliance load", () => {
  it("adds up to the annual figure", () => {
    const load = new ApplianceLoad(TEST_APPLIANCE_LOAD, 2025, STEPS).perStepKWh;
    expect(sum(load)).toBeCloseTo(2_700, 0);
  });

  it("peaks in the evening and uses more in winter", () => {
    const load = new ApplianceLoad(TEST_APPLIANCE_LOAD, 2025, STEPS).perStepKWh;
    const day = 14 * 48; // a Wednesday in January
    expect(load[day + 37]).toBeGreaterThan(load[day + 6]!);
    expect(load[day + 37]).toBeGreaterThan(load[182 * 48 + 37]!);
  });

  it("rejects a profile of the wrong length", () => {
    const short = { ...TEST_APPLIANCE_LOAD, weekdayHalfHourly: [1, 2, 3] };
    expect(() => new ApplianceLoad(short, 2025, STEPS)).toThrow(RangeError);
  });
});

describe("cooking within the appliance load", () => {
  it.each(["electric", "mixed", "gas"] as const)(
    "keeps today's annual figure whole on a cooker that is %s",
    (today) => {
      const load = new ApplianceLoad(cookingOn(today), 2025, STEPS).perStepKWh;
      expect(sum(load)).toBeCloseTo(2_700, 0);
    },
  );

  it("adds only the extra electricity when a home switches to electric cooking", () => {
    const extra = { electric: 0, mixed: 200, gas: 400 };
    for (const today of ["electric", "mixed", "gas"] as const) {
      const before = new ApplianceLoad(cookingOn(today), 2025, STEPS).perStepKWh;
      const after = new ApplianceLoad(cookingOn(today), 2025, STEPS, true).perStepKWh;
      expect(sum(after) - sum(before)).toBeCloseTo(extra[today], 0);
      // Cooking is the only thing that changes, so nothing moves overnight and dinner grows most.
      expect(after[4]).toBe(before[4]);
      if (extra[today] > 0) expect(after[34]).toBeGreaterThan(before[34]!);
    }
  });

  it("warms the home the same before and after switching", () => {
    const before = new ApplianceLoad(cookingOn("gas"), 2025, STEPS).gainsPerStepKWh;
    const after = new ApplianceLoad(cookingOn("gas"), 2025, STEPS, true).gainsPerStepKWh;
    expect(after).toEqual(before);
    // An all-electric home's heat is the electricity it uses.
    const electric = new ApplianceLoad(cookingOn("electric"), 2025, STEPS);
    expect(electric.gainsPerStepKWh).toEqual(electric.perStepKWh);
  });

  it("never cooks with more electricity than the home uses today", () => {
    const small = { ...cookingOn("mixed"), annualKWh: 100 };
    const load = new ApplianceLoad(small, 2025, STEPS).perStepKWh;
    expect(sum(load)).toBeCloseTo(100, 1);
    expect(Math.min(...load)).toBeGreaterThanOrEqual(0);
  });
});
