import { describe, expect, it } from "vite-plus/test";
import { ApplianceLoad } from "#src/simulation/devices/appliance-load.ts";
import { DEFAULT_APPLIANCE_LOAD } from "#src/simulation/household.ts";

describe("appliance load", () => {
  it("adds up to the annual figure", () => {
    const load = new ApplianceLoad(DEFAULT_APPLIANCE_LOAD, 2025, 17_520).perStepKWh;
    expect(load.reduce((total, value) => total + value, 0)).toBeCloseTo(2_700, 0);
  });

  it("peaks in the evening and uses more in winter", () => {
    const load = new ApplianceLoad(DEFAULT_APPLIANCE_LOAD, 2025, 17_520).perStepKWh;
    const day = 14 * 48; // a Wednesday in January
    expect(load[day + 37]).toBeGreaterThan(load[day + 6]!);
    expect(load[day + 37]).toBeGreaterThan(load[182 * 48 + 37]!);
  });
});
