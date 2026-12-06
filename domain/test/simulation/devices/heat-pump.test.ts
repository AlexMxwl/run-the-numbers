import { describe, expect, it } from "vite-plus/test";
import { HeatPump } from "../../../src/simulation/devices/heat-pump.ts";
import { DEFAULT_HEATING } from "../../../src/simulation/household.ts";

describe("heat pump", () => {
  const heatPump = new HeatPump(DEFAULT_HEATING.heatPump);

  it("is less efficient in colder weather and at higher flow temperatures", () => {
    expect(heatPump.spaceCop(-5)).toBeLessThan(heatPump.spaceCop(10));
    expect(heatPump.hotWaterCop(5)).toBeLessThan(heatPump.spaceCop(5));
  });

  it("keeps its COP within the allowed range", () => {
    for (const outdoor of [-20, 0, 20, 44, 60]) {
      expect(heatPump.spaceCop(outdoor)).toBeGreaterThanOrEqual(1.5);
      expect(heatPump.spaceCop(outdoor)).toBeLessThanOrEqual(5);
    }
  });
});
