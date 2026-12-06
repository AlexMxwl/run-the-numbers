import { describe, expect, it } from "vite-plus/test";
import { BaseLoad } from "../../src/simulation/devices/base-load.ts";
import { Battery } from "../../src/simulation/devices/battery.ts";
import { Building } from "../../src/simulation/devices/building.ts";
import { ElectricVehicle } from "../../src/simulation/devices/electric-vehicle.ts";
import { HeatPump } from "../../src/simulation/devices/heat-pump.ts";
import { HotWaterTank } from "../../src/simulation/devices/hot-water.ts";
import { SolarArray } from "../../src/simulation/devices/solar.ts";
import {
  DEFAULT_BASE_LOAD,
  DEFAULT_BATTERY,
  DEFAULT_EV,
  DEFAULT_HEATING,
  DEFAULT_SOLAR,
} from "../../src/simulation/household.ts";

describe("solar array", () => {
  const solar = new SolarArray(DEFAULT_SOLAR);

  it("generates nothing in the dark", () => {
    expect(solar.generate(0, 10)).toBe(0);
  });

  it("gives about kWp × inverter efficiency at 1,000 W/m² and 25 °C cells", () => {
    // Air at 25 °C minus the cell's rise above air, so the cells sit at 25 °C.
    const airForCellsAt25 = 25 - (1000 * (DEFAULT_SOLAR.nominalCellTemperatureC - 20)) / 800;
    expect(solar.generate(1000, airForCellsAt25)).toBeCloseTo(4 * 0.96 * 0.5, 6);
  });

  it("produces less when hot", () => {
    expect(solar.generate(800, 30)).toBeLessThan(solar.generate(800, 0));
  });
});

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
});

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

describe("base load", () => {
  it("adds up to the annual figure", () => {
    const load = new BaseLoad(DEFAULT_BASE_LOAD, 2025, 17_520).perStepKWh;
    expect(load.reduce((total, value) => total + value, 0)).toBeCloseTo(2_700, 0);
  });

  it("peaks in the evening and uses more in winter", () => {
    const load = new BaseLoad(DEFAULT_BASE_LOAD, 2025, 17_520).perStepKWh;
    const day = 14 * 48; // a Wednesday in January
    expect(load[day + 37]).toBeGreaterThan(load[day + 6]!);
    expect(load[day + 37]).toBeGreaterThan(load[182 * 48 + 37]!);
  });
});
