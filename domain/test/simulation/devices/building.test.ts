import { describe, expect, it } from "vite-plus/test";
import { Building } from "../../../src/simulation/devices/building.ts";
import { DEFAULT_HEATING } from "../../../src/simulation/household.ts";

describe("building", () => {
  it("wants no heat when it is warm outside", () => {
    const building = new Building(DEFAULT_HEATING.building);
    expect(building.heatWantedKWh(20, 25, 0)).toBe(0);
  });

  it("reaches the setpoint when given the heat it asks for", () => {
    const building = new Building(DEFAULT_HEATING.building);
    building.indoorTemperatureC = 15;
    const heat = building.heatWantedKWh(20, 0, 0.2);
    building.apply(heat, 0, 0.2);
    expect(building.indoorTemperatureC).toBeCloseTo(20, 6);
  });

  it("cools towards the outdoor temperature without heating", () => {
    const building = new Building(DEFAULT_HEATING.building);
    for (let i = 0; i < 48; i++) building.apply(0, 0, 0);
    expect(building.indoorTemperatureC).toBeLessThan(20);
    expect(building.indoorTemperatureC).toBeGreaterThan(0);
  });
});
