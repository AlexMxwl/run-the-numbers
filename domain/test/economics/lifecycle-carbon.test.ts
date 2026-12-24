import { describe, expect, it } from "vite-plus/test";
import {
  type DeviceSizes,
  type EmbodiedCarbonParams,
  carShare,
  lifecycleCarbon,
} from "#src/economics/lifecycle-carbon.ts";
import { type LifetimeCostParams } from "#src/economics/lifetime-costs.ts";
import type { DeviceSelection } from "#src/simulation/household.ts";
import type { Cooker } from "#src/simulation/devices/cooking.ts";
import { TEST_EMBODIED_CARBON, TEST_LIFETIME_COSTS } from "../test-household.ts";

const NONE: DeviceSelection = { solar: false, battery: false, heatPump: false, ev: false };
const SIZES: DeviceSizes = { solarKWp: 4, batteryKWh: 10, evBatteryKWh: 50 };

/** Round figures, and nothing replaced within 20 years unless a test says so. */
const CARBON: EmbodiedCarbonParams = {
  solarKgPerKWp: 1_000,
  inverterKg: 100,
  batteryKgPerKWh: 100,
  heatPumpKg: 2_000,
  chargerKg: 50,
  evKg: 6_000,
  evBatteryKgPerKWh: 80,
  hobKg: 100,
  ovenKg: 400,
  boilerKg: 300,
  petrolCarKg: 7_000,
  // As long as either car is kept, both bought new: each household carries the whole car.
  carWorkingLifeYears: 10,
  todaysCarAgeYears: 5,
};

const COSTS: LifetimeCostParams = {
  ...TEST_LIFETIME_COSTS,
  solar: { ...TEST_LIFETIME_COSTS.solar, lifetimeYears: 25, inverterLifetimeYears: 0 },
  battery: { ...TEST_LIFETIME_COSTS.battery, lifetimeYears: 10 },
  heatPump: { ...TEST_LIFETIME_COSTS.heatPump, lifetimeYears: 20 },
  charger: { ...TEST_LIFETIME_COSTS.charger, lifetimeYears: 20 },
  ev: { ...TEST_LIFETIME_COSTS.ev, lifetimeYears: 10 },
  avoided: { ...TEST_LIFETIME_COSTS.avoided, boilerLifetimeYears: 15, boilerAgeYears: 10 },
  periodYears: 20,
};

describe("lifecycleCarbon", () => {
  it("counts the baseline's own boiler and petrol car replacements", () => {
    // Boiler due at year 5 (15 − 10), lasting 15: worn out just as the period ends.
    // Petrol car due at year 5, then 15, each kept 10: both count in full, though 5 of 10 years are left at year 20.
    const result = lifecycleCarbon(CARBON, COSTS, NONE, SIZES, 4_000, 4_000, true);
    const boiler = 300;
    const cars = 2 * 7_000;
    expect(result.upfrontKg).toBe(0);
    expect(result.baselineLifetimeKg).toBeCloseTo(boiler + cars + 80_000);
    expect(result.lifetimeKg).toBeCloseTo(result.baselineLifetimeKg);
    expect(result.reductionKg).toBeCloseTo(0);
    expect(result.paybackYears).toBe(0);
  });

  it("leaves petrol cars out when driving is not counted", () => {
    const result = lifecycleCarbon(CARBON, COSTS, NONE, SIZES, 4_000, 4_000, false);
    expect(result.breakdown.petrolCar).toBe(0);
    expect(result.baselineLifetimeKg).toBeCloseTo(300 + 80_000);
  });

  it("makes a new hob once when a setup switches cooking, and an oven only if today's burns gas", () => {
    const switchFrom = (cooker: Cooker | null) =>
      lifecycleCarbon(CARBON, COSTS, NONE, SIZES, 4_000, 4_000, false, undefined, cooker);
    expect(switchFrom(null).upfrontKg).toBe(0);
    expect(switchFrom("electric").upfrontKg).toBe(0);
    expect(switchFrom("mixed").upfrontKg).toBe(100);
    const gas = switchFrom("gas");
    expect(gas.upfrontKg).toBe(500);
    expect(gas.breakdown.cooking).toBe(500);
    expect(gas.reductionKg).toBeCloseTo(-500);
    expect(gas.yearlyEmissions[0]!.system.cooking).toBe(500);
    expect(gas.yearlyEmissions[0]!.baseline.cooking).toBe(0);
  });

  it("scales solar by its peak power and a battery by its capacity", () => {
    const result = lifecycleCarbon(
      CARBON,
      COSTS,
      { ...NONE, solar: true, battery: true },
      SIZES,
      3_000,
      4_000,
      false,
    );
    expect(result.upfrontKg).toBe(4 * 1_000 + 10 * 100);
    // The battery is made again at year 10. The panels have 5 of 25 years left, but no credit is given for them.
    expect(result.breakdown.battery).toBe(2_000);
    expect(result.embodiedKg).toBeCloseTo(4_000 + 2_000 + 300);
  });

  it("replaces the inverter between panels, but not with new panels", () => {
    const costs: LifetimeCostParams = {
      ...COSTS,
      solar: { ...COSTS.solar, lifetimeYears: 10, inverterLifetimeYears: 5 },
    };
    const result = lifecycleCarbon(CARBON, costs, { ...NONE, solar: true }, SIZES, 0, 0, false);
    // Inverters at years 5 and 15; years 0 and 10 come with the panels.
    expect(result.breakdown.inverter).toBe(200);
    expect(result.breakdown.solar).toBe(8_000);
  });

  it("credits the boiler and petrol car a setup no longer buys", () => {
    const result = lifecycleCarbon(
      CARBON,
      COSTS,
      { ...NONE, heatPump: true, ev: true },
      SIZES,
      2_000,
      4_000,
      true,
    );
    const ev = 6_000 + 80 * 50;
    expect(result.upfrontKg).toBe(2_000 + ev + 50);
    expect(result.breakdown.boiler).toBe(0);
    expect(result.breakdown.petrolCar).toBe(0);
    // The EV is made again at year 10, and worn out just as the period ends.
    expect(result.lifetimeKg).toBeCloseTo(2_000 + 2 * ev + 50 + 40_000);
    expect(result.reductionKg).toBeCloseTo(result.baselineLifetimeKg - result.lifetimeKg);
    expect(result.reductionShare).toBeCloseTo(result.reductionKg / result.baselineLifetimeKg);
  });

  it("keeps buying the boiler and petrol car a setup does not replace", () => {
    const solar = lifecycleCarbon(
      CARBON,
      COSTS,
      { ...NONE, solar: true },
      SIZES,
      3_500,
      4_000,
      true,
    );
    const none = lifecycleCarbon(CARBON, COSTS, NONE, SIZES, 4_000, 4_000, true);
    expect(solar.breakdown.boiler).toBe(none.breakdown.boiler);
    expect(solar.breakdown.petrolCar).toBe(none.breakdown.petrolCar);
    // Only the panels and the carbon saved in use differ: 4,000 kg made, 10,000 saved.
    expect(solar.reductionKg).toBeCloseTo(10_000 - 4_000);
  });

  it("pays back the carbon of making the devices from the carbon saved in use", () => {
    // 4,000 kg of panels, saving 1,000 kg a year: paid back in 4 years.
    const result = lifecycleCarbon(
      CARBON,
      COSTS,
      { ...NONE, solar: true },
      SIZES,
      3_000,
      4_000,
      false,
    );
    expect(result.paybackYears).toBeCloseTo(4);
    expect(result.yearlyReductionKg).toHaveLength(21);
    expect(result.yearlyReductionKg[0]).toBe(-4_000);
    expect(result.yearlyReductionKg[4]).toBeCloseTo(0);
  });

  it("does not pay back when the period ends first", () => {
    const result = lifecycleCarbon(
      CARBON,
      COSTS,
      { ...NONE, solar: true },
      SIZES,
      3_990,
      4_000,
      false,
    );
    expect(result.paybackYears).toBeNull();
    expect(result.reductionKg).toBeLessThan(0);
  });

  it("breaks the reduction down year by year, adding up to it", () => {
    const result = lifecycleCarbon(
      CARBON,
      COSTS,
      { ...NONE, solar: true, ev: true },
      SIZES,
      2_500,
      4_000,
      true,
    );
    const total = (breakdown: Record<string, number>) =>
      Object.values(breakdown).reduce((sum, kg) => sum + kg, 0);
    let running = 0;
    result.yearlyBreakdown.forEach((year, index) => {
      running -= total(year);
      expect(running).toBeCloseTo(result.yearlyReductionKg[index]!, 6);
    });
    expect(result.yearlyBreakdown).toHaveLength(21);
    expect(result.yearlyBreakdown[0]!.ev).toBe(6_000 + 80 * 50);
    // The petrol cars not made, at years 5 and 15, are credited; the boiler, made by both, nets to zero.
    expect(result.yearlyBreakdown[5]!.petrolCar).toBe(-7_000);
    expect(result.yearlyBreakdown[5]!.boiler).toBe(0);
    expect(result.yearlyBreakdown[1]!.operational).toBeCloseTo(-1_500);
  });

  it("shares a car's carbon by the part of its working life the household uses", () => {
    expect(carShare(16, 0, 12)).toBe(12 / 16);
    expect(carShare(16, 0, 20)).toBe(1);
    // Bought at 6 years old and kept 6 more.
    expect(carShare(16, 6, 6)).toBe(6 / 16);
    // Bought at 12, scrapped at 16 though kept for 6.
    expect(carShare(16, 12, 6)).toBe(4 / 16);
    expect(carShare(16, 20, 6)).toBe(0);
  });

  it("counts a share of a used EV and of the used petrol cars not bought", () => {
    const carbon: EmbodiedCarbonParams = { ...CARBON, carWorkingLifeYears: 16 };
    const costs: LifetimeCostParams = {
      ...COSTS,
      ev: { ...COSTS.ev, bought: "used", ageWhenBoughtYears: 4 },
    };
    const result = lifecycleCarbon(carbon, costs, { ...NONE, ev: true }, SIZES, 0, 0, true);
    // Each car is bought 4 years old and kept 10 of the 12 it has left.
    expect(result.yearlyBreakdown[0]!.ev).toBeCloseTo(((6_000 + 80 * 50) * 10) / 16);
    expect(result.yearlyBreakdown[5]!.petrolCar).toBeCloseTo((-7_000 * 10) / 16);
  });

  it("carries none of a car bought past its working life", () => {
    const costs: LifetimeCostParams = {
      ...COSTS,
      ev: { ...COSTS.ev, bought: "used", ageWhenBoughtYears: 25 },
    };
    const result = lifecycleCarbon(CARBON, costs, { ...NONE, ev: true }, SIZES, 0, 0, true);
    expect(result.yearlyBreakdown[0]!.ev).toBe(0);
  });

  it("ignores the age of a car bought new", () => {
    const costs: LifetimeCostParams = {
      ...COSTS,
      ev: { ...COSTS.ev, bought: "new", ageWhenBoughtYears: 4 },
    };
    const result = lifecycleCarbon(CARBON, costs, { ...NONE, ev: true }, SIZES, 0, 0, true);
    expect(result.yearlyBreakdown[0]!.ev).toBe(6_000 + 80 * 50);
  });

  it("buys the first petrol car when today's has been kept as long as a car is kept", () => {
    const carbon = { ...CARBON, todaysCarAgeYears: 8 };
    // Kept 10 years, 8 of them gone: due at year 2, then 12.
    const ev = lifecycleCarbon(carbon, COSTS, { ...NONE, ev: true }, SIZES, 0, 0, true);
    expect(ev.yearlyBreakdown[2]!.petrolCar).toBe(-7_000);
    expect(ev.yearlyBreakdown[12]!.petrolCar).toBe(-7_000);
    const solar = lifecycleCarbon(carbon, COSTS, { ...NONE, solar: true }, SIZES, 0, 0, true);
    expect(solar.breakdown.petrolCar).toBe(14_000);
  });

  it("has sourced defaults for every device", () => {
    for (const value of Object.values(TEST_EMBODIED_CARBON)) expect(value).toBeGreaterThan(0);
  });
});

describe("lifecycleCarbon on a changing grid", () => {
  const halving = Array.from({ length: 20 }, (_, year) => (year < 10 ? 1 : 0.5));

  it("scales only the grid's part of each year", () => {
    // 1,000 kg of the setup's 3,000 is grid; 500 of the baseline's 4,000.
    const result = lifecycleCarbon(CARBON, COSTS, NONE, SIZES, 3_000, 4_000, false, {
      gridKg: 1_000,
      baselineGridKg: 500,
      factors: halving,
    });
    expect(result.operationalKg).toBeCloseTo(20 * 3_000 - 10 * 500);
    expect(result.baselineLifetimeKg).toBeCloseTo(300 + 20 * 4_000 - 10 * 250);
  });

  it("matches the flat grid when every factor is 1", () => {
    const flat = lifecycleCarbon(CARBON, COSTS, NONE, SIZES, 3_000, 4_000, false);
    const ones = lifecycleCarbon(CARBON, COSTS, NONE, SIZES, 3_000, 4_000, false, {
      gridKg: 1_000,
      baselineGridKg: 500,
      factors: Array.from({ length: 20 }, () => 1),
    });
    const { yearlyEmissions: _ones, ...onesRest } = ones;
    const { yearlyEmissions: _flat, ...flatRest } = flat;
    expect(onesRest).toEqual(flatRest);
  });

  it("brings an electric setup's payback forward as the grid cleans up", () => {
    // A heat pump: more grid carbon than the baseline, less gas.
    const devices = { ...NONE, heatPump: true };
    const flat = lifecycleCarbon(CARBON, COSTS, devices, SIZES, 3_800, 4_000, false);
    const cleaner = lifecycleCarbon(CARBON, COSTS, devices, SIZES, 3_800, 4_000, false, {
      gridKg: 2_000,
      baselineGridKg: 500,
      factors: Array.from({ length: 20 }, (_, year) => Math.max(0.2, 1 - year * 0.1)),
    });
    expect(cleaner.reductionKg).toBeGreaterThan(flat.reductionKg);
    expect(cleaner.paybackYears!).toBeLessThan(flat.paybackYears ?? Infinity);
  });
});

describe("lifecycleCarbon's emissions year by year", () => {
  const total = (line: Readonly<Record<string, number>>) =>
    Object.values(line).reduce((sum, kg) => sum + kg, 0);
  const devices = { ...NONE, solar: true, heatPump: true };
  const grid = {
    gridKg: 1_500,
    baselineGridKg: 500,
    factors: Array.from({ length: 20 }, (_, year) => 1 - year * 0.04),
  };
  const result = lifecycleCarbon(CARBON, COSTS, devices, SIZES, 2_000, 4_000, true, grid);

  it("adds up to each side's lifetime carbon", () => {
    expect(result.yearlyEmissions).toHaveLength(21);
    const own = result.yearlyEmissions.reduce((sum, year) => sum + total(year.system), 0);
    const baseline = result.yearlyEmissions.reduce((sum, year) => sum + total(year.baseline), 0);
    expect(own).toBeCloseTo(result.lifetimeKg, 6);
    expect(baseline).toBeCloseTo(result.baselineLifetimeKg, 6);
    expect(baseline - own).toBeCloseTo(result.reductionKg, 6);
  });

  it("puts the devices on day one, and the energy in each year after", () => {
    const [dayOne, first] = result.yearlyEmissions;
    expect(dayOne!.system.solar).toBe(4_000);
    expect(dayOne!.system.heatPump).toBe(2_000);
    expect(dayOne!.system.electricity).toBe(0);
    expect(first!.system.electricity).toBe(1_500);
    expect(first!.system.gasAndPetrol).toBe(500);
    expect(result.yearlyEmissions[20]!.system.electricity).toBeCloseTo(1_500 * 0.24);
    // The baseline's boiler is replaced at year 5, and gas does not get cleaner.
    expect(result.yearlyEmissions[5]!.baseline.boiler).toBe(300);
    expect(result.yearlyEmissions[20]!.baseline.gasAndPetrol).toBe(3_500);
  });

  it("never goes below zero, with no credit for the life left in devices", () => {
    for (const year of result.yearlyEmissions) {
      for (const kg of [...Object.values(year.system), ...Object.values(year.baseline)]) {
        expect(kg).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("counts energy as a whole when the grid's part is not known", () => {
    const flat = lifecycleCarbon(CARBON, COSTS, devices, SIZES, 2_000, 4_000, true);
    expect(flat.yearlyEmissions[1]!.system.inUse).toBe(2_000);
    expect(flat.yearlyEmissions[1]!.system.electricity).toBe(0);
  });
});
