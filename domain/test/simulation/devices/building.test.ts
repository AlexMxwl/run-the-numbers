import { describe, expect, it } from "vite-plus/test";
import { Building } from "#src/simulation/devices/building.ts";
import { DEFAULT_HEATING } from "#src/simulation/household.ts";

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

  it("offers no room to pre-heat when it is warm outside or pre-heating is off", () => {
    expect(new Building(DEFAULT_HEATING.building).preHeatRoomKWh(20, 25, 0)).toBe(0);
    const off = new Building({ ...DEFAULT_HEATING.building, maxPreHeatC: 0 });
    expect(off.preHeatRoomKWh(20, 0, 0)).toBe(0);
  });

  it("reaches the top of its comfort band when given the setpoint's heat and the room to pre-heat", () => {
    const building = new Building(DEFAULT_HEATING.building);
    const heat = building.heatWantedKWh(20, 0, 0.2) + building.preHeatRoomKWh(20, 0, 0.2);
    building.apply(heat, 0, 0.2);
    expect(building.indoorTemperatureC).toBeCloseTo(21, 6);
  });

  it("looks three hours ahead for the day setpoint", () => {
    const building = new Building(DEFAULT_HEATING.building);
    // The day setpoint of 20 °C starts at 07:00 (slot 14); the night one is 17 °C.
    expect(building.preHeatCeilingC(7)).toBe(18); // 03:30
    expect(building.preHeatCeilingC(8)).toBe(21); // 04:00
    expect(building.preHeatCeilingC(44)).toBe(18); // 22:00
  });

  it("coasts above the setpoint, asking for no heat until it cools back to it", () => {
    const building = new Building(DEFAULT_HEATING.building);
    building.indoorTemperatureC = 21;
    expect(building.heatWantedKWh(32, 0, 0)).toBe(0);
  });
});
