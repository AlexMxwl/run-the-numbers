import { describe, expect, it } from "vite-plus/test";
import { HotWaterTank } from "../../../src/simulation/devices/hot-water.ts";
import { DEFAULT_HEATING } from "../../../src/simulation/household.ts";

describe("hot water tank", () => {
  it("holds about 9.3 kWh for 200 litres heated from 10 to 50 °C", () => {
    expect(new HotWaterTank(DEFAULT_HEATING.hotWater).capacityKWh).toBeCloseTo(9.3, 1);
  });

  it("asks for heat only once it falls below the reheat threshold, then heats to full", () => {
    const tank = new HotWaterTank(DEFAULT_HEATING.hotWater);
    expect(tank.heatWantedKWh(4)).toBe(0);
    tank.storedKWh = tank.capacityKWh * 0.5;
    const first = tank.heatWantedKWh(1);
    expect(first).toBe(1);
    tank.apply(first);
    expect(tank.heatWantedKWh(10)).toBeCloseTo(tank.capacityKWh * 0.5 - 1, 6);
  });
});
