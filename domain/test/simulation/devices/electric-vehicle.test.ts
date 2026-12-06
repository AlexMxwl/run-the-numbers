import { describe, expect, it } from "vite-plus/test";
import { ElectricVehicle } from "../../../src/simulation/devices/electric-vehicle.ts";
import { DEFAULT_EV } from "../../../src/simulation/household.ts";

describe("electric vehicle", () => {
  // 2025-01-06 is a Monday (day 5); 2025-01-04 is a Saturday (day 3).
  const monday = 5 * 48;
  const saturday = 3 * 48;

  it("is away from 08:00 to 18:00 on weekdays and loses the trip's energy on return", () => {
    const ev = new ElectricVehicle(DEFAULT_EV, 2025, 17_520);
    for (let step = 0; step <= monday + 16; step++) ev.advance(step);
    expect(ev.pluggedIn).toBe(false);
    const before = ev.stateOfChargeKWh;
    for (let step = monday + 17; step <= monday + 36; step++) ev.advance(step);
    expect(ev.pluggedIn).toBe(true);
    expect(ev.stateOfChargeKWh).toBeCloseTo(before - 40 * 0.19, 6);
  });

  it("stays home at weekends", () => {
    const ev = new ElectricVehicle(DEFAULT_EV, 2025, 17_520);
    for (let step = 0; step <= saturday + 24; step++) ev.advance(step);
    expect(ev.pluggedIn).toBe(true);
  });

  it("cannot charge while away and never charges past its target", () => {
    const ev = new ElectricVehicle(DEFAULT_EV, 2025, 17_520);
    expect(ev.maxChargeKWh()).toBe(0);
    for (let step = 0; step <= monday + 20; step++) ev.advance(step);
    expect(ev.maxChargeKWh()).toBe(0);
  });
});
