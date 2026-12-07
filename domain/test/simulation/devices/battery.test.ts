import { describe, expect, it } from "vite-plus/test";
import { Battery } from "#src/simulation/devices/battery.ts";
import { DEFAULT_BATTERY } from "#src/simulation/household.ts";

describe("battery", () => {
  it("starts at its reserve and never goes below it or above capacity", () => {
    const battery = new Battery(DEFAULT_BATTERY);
    expect(battery.stateOfChargeKWh).toBe(1);
    expect(battery.maxDischargeKWh()).toBe(0);
    for (let i = 0; i < 20; i++) battery.apply(battery.maxChargeKWh(), 0);
    expect(battery.stateOfChargeKWh).toBeCloseTo(10, 6);
    expect(battery.maxChargeKWh()).toBeCloseTo(0, 6);
  });

  it("is limited to its power rating per step", () => {
    const battery = new Battery(DEFAULT_BATTERY);
    expect(battery.maxChargeKWh()).toBe(2.5);
  });

  it("returns the round-trip efficiency of what went in", () => {
    const battery = new Battery(DEFAULT_BATTERY);
    battery.apply(2, 0);
    let delivered = 0;
    while (battery.maxDischargeKWh() > 0) {
      const out = battery.maxDischargeKWh();
      battery.apply(0, out);
      delivered += out;
    }
    expect(delivered).toBeCloseTo(2 * 0.9, 6);
  });

  it("reports the energy it loses, so a full round trip loses what it does not return", () => {
    const battery = new Battery(DEFAULT_BATTERY);
    let lost = battery.apply(2, 0);
    let delivered = 0;
    while (battery.maxDischargeKWh() > 0) {
      const out = battery.maxDischargeKWh();
      lost += battery.apply(0, out);
      delivered += out;
    }
    expect(lost).toBeCloseTo(2 - delivered, 6);
  });
});
