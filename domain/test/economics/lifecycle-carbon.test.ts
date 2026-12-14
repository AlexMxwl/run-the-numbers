import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_EMBODIED_CARBON,
  type DeviceSizes,
  type EmbodiedCarbonParams,
  carShare,
  evExtraKg,
  lifecycleCarbon,
} from "#src/economics/lifecycle-carbon.ts";
import { DEFAULT_LIFETIME_COSTS, type LifetimeCostParams } from "#src/economics/lifetime-costs.ts";
import type { DeviceSelection } from "#src/simulation/household.ts";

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
  petrolCarKg: 7_000,
  // No longer than the EV is kept: the household carries the whole of its extra carbon.
  carWorkingLifeYears: 20,
  boilerKg: 300,
};

/** The EV's extra carbon over the petrol car with these figures: 6,000 + 80 × 50 − 7,000. */
const EV_EXTRA = 3_000;

const COSTS: LifetimeCostParams = {
  ...DEFAULT_LIFETIME_COSTS,
  solar: { ...DEFAULT_LIFETIME_COSTS.solar, lifetimeYears: 25, inverterLifetimeYears: 0 },
  battery: { ...DEFAULT_LIFETIME_COSTS.battery, lifetimeYears: 10 },
  heatPump: { ...DEFAULT_LIFETIME_COSTS.heatPump, lifetimeYears: 20 },
  charger: { ...DEFAULT_LIFETIME_COSTS.charger, lifetimeYears: 20 },
  ev: { ...DEFAULT_LIFETIME_COSTS.ev, lifetimeYears: 20 },
  avoided: { ...DEFAULT_LIFETIME_COSTS.avoided, boilerLifetimeYears: 15, boilerAgeYears: 10 },
  periodYears: 20,
};

describe("lifecycleCarbon", () => {
  it("counts the baseline's own boiler replacements", () => {
    // Boiler due at year 5 (15 − 10), lasting 15: worn out just as the period ends.
    const result = lifecycleCarbon(CARBON, COSTS, NONE, SIZES, 4_000, 4_000);
    expect(result.upfrontKg).toBe(0);
    expect(result.baselineLifetimeKg).toBeCloseTo(300 + 80_000);
    expect(result.lifetimeKg).toBeCloseTo(result.baselineLifetimeKg);
    expect(result.reductionKg).toBeCloseTo(0);
    expect(result.paybackYears).toBe(0);
  });

  it("scales solar by its peak power and a battery by its capacity", () => {
    const result = lifecycleCarbon(
      CARBON,
      COSTS,
      { ...NONE, solar: true, battery: true },
      SIZES,
      3_000,
      4_000,
    );
    expect(result.upfrontKg).toBe(4 * 1_000 + 10 * 100);
    // The battery is made again at year 10 and is worn out at year 20; the panels have 5 of 25 years left.
    expect(result.breakdown.battery).toBe(2_000);
    expect(result.breakdown.leftOver).toBeCloseTo(-(4_000 * 5) / 25);
    expect(result.embodiedKg).toBeCloseTo(4_000 + 2_000 + 300 - 800);
  });

  it("replaces the inverter between panels, but not with new panels", () => {
    const costs: LifetimeCostParams = {
      ...COSTS,
      solar: { ...COSTS.solar, lifetimeYears: 10, inverterLifetimeYears: 5 },
    };
    const result = lifecycleCarbon(CARBON, costs, { ...NONE, solar: true }, SIZES, 0, 0);
    // Inverters at years 5 and 15; years 0 and 10 come with the panels.
    expect(result.breakdown.inverter).toBe(200);
    expect(result.breakdown.solar).toBe(8_000);
  });

  it("counts only the EV's extra carbon over a petrol car, and credits the boilers not bought", () => {
    const result = lifecycleCarbon(
      CARBON,
      COSTS,
      { ...NONE, heatPump: true, ev: true },
      SIZES,
      2_000,
      4_000,
    );
    expect(result.upfrontKg).toBe(2_000 + EV_EXTRA + 50);
    expect(result.breakdown.boiler).toBe(0);
    expect(result.lifetimeKg).toBeCloseTo(2_000 + EV_EXTRA + 50 + 40_000);
    expect(result.reductionKg).toBeCloseTo(result.baselineLifetimeKg - result.lifetimeKg);
    expect(result.reductionShare).toBeCloseTo(result.reductionKg / result.baselineLifetimeKg);
  });

  it("keeps buying the boiler a setup does not replace", () => {
    const solar = lifecycleCarbon(CARBON, COSTS, { ...NONE, solar: true }, SIZES, 3_500, 4_000);
    const none = lifecycleCarbon(CARBON, COSTS, NONE, SIZES, 4_000, 4_000);
    expect(solar.breakdown.boiler).toBe(none.breakdown.boiler);
    // Only the panels and the carbon saved in use differ: 4,000 kg made, 800 credited, 10,000 saved.
    expect(solar.reductionKg).toBeCloseTo(10_000 - 3_200);
  });

  it("pays back the carbon of making the devices from the carbon saved in use", () => {
    // 4,000 kg of panels, saving 1,000 kg a year: paid back in 4 years.
    const result = lifecycleCarbon(CARBON, COSTS, { ...NONE, solar: true }, SIZES, 3_000, 4_000);
    expect(result.paybackYears).toBeCloseTo(4);
    expect(result.yearlyReductionKg).toHaveLength(21);
    expect(result.yearlyReductionKg[0]).toBe(-4_000);
    expect(result.yearlyReductionKg[4]).toBeCloseTo(0);
  });

  it("does not pay back when the period ends first", () => {
    const result = lifecycleCarbon(CARBON, COSTS, { ...NONE, solar: true }, SIZES, 3_990, 4_000);
    expect(result.paybackYears).toBeNull();
    expect(result.reductionKg).toBeLessThan(0);
  });

  it("breaks the reduction down year by year, adding up to it", () => {
    const result = lifecycleCarbon(
      CARBON,
      COSTS,
      { ...NONE, solar: true, heatPump: true, ev: true },
      SIZES,
      2_500,
      4_000,
    );
    const total = (breakdown: Record<string, number>) =>
      Object.values(breakdown).reduce((sum, kg) => sum + kg, 0);
    let running = 0;
    result.yearlyBreakdown.forEach((year, index) => {
      running -= total(year);
      expect(running).toBeCloseTo(result.yearlyReductionKg[index]!, 6);
    });
    expect(result.yearlyBreakdown).toHaveLength(21);
    expect(result.yearlyBreakdown[0]!.ev).toBe(EV_EXTRA);
    // The boiler not made, at year 5, is credited.
    expect(result.yearlyBreakdown[5]!.boiler).toBe(-300);
    expect(result.yearlyBreakdown[1]!.operational).toBeCloseTo(-1_500);
  });

  it("nets a boiler both the setup and the baseline make to zero", () => {
    const result = lifecycleCarbon(CARBON, COSTS, { ...NONE, solar: true }, SIZES, 0, 0);
    expect(result.yearlyBreakdown[5]!.boiler).toBe(0);
  });

  it("shares an EV's extra carbon by the part of its working life the household uses", () => {
    expect(carShare(16, 12)).toBe(12 / 16);
    expect(carShare(16, 20)).toBe(1);
    const carbon = { ...CARBON, carWorkingLifeYears: 16 };
    const costs = { ...COSTS, ev: { ...COSTS.ev, lifetimeYears: 12 } };
    const result = lifecycleCarbon(carbon, costs, { ...NONE, ev: true }, SIZES, 0, 0);
    expect(result.yearlyBreakdown[0]!.ev).toBeCloseTo((EV_EXTRA * 12) / 16);
  });

  it("has sourced defaults, with an EV costing more carbon to make than a petrol car", () => {
    for (const value of Object.values(DEFAULT_EMBODIED_CARBON)) expect(value).toBeGreaterThan(0);
    // 6,500 + 73 × 60 − 7,200: mostly the battery.
    expect(evExtraKg(DEFAULT_EMBODIED_CARBON, 60)).toBe(3_680);
  });
});

describe("lifecycleCarbon on a changing grid", () => {
  const halving = Array.from({ length: 20 }, (_, year) => (year < 10 ? 1 : 0.5));

  it("scales only the grid's part of each year", () => {
    // 1,000 kg of the setup's 3,000 is grid; 500 of the baseline's 4,000.
    const result = lifecycleCarbon(CARBON, COSTS, NONE, SIZES, 3_000, 4_000, {
      gridKg: 1_000,
      baselineGridKg: 500,
      factors: halving,
    });
    expect(result.operationalKg).toBeCloseTo(20 * 3_000 - 10 * 500);
    expect(result.baselineLifetimeKg).toBeCloseTo(300 + 20 * 4_000 - 10 * 250);
  });

  it("matches the flat grid when every factor is 1", () => {
    const flat = lifecycleCarbon(CARBON, COSTS, NONE, SIZES, 3_000, 4_000);
    const ones = lifecycleCarbon(CARBON, COSTS, NONE, SIZES, 3_000, 4_000, {
      gridKg: 1_000,
      baselineGridKg: 500,
      factors: Array.from({ length: 20 }, () => 1),
    });
    expect(ones).toEqual(flat);
  });

  it("brings an electric setup's payback forward as the grid cleans up", () => {
    // A heat pump: more grid carbon than the baseline, less gas.
    const devices = { ...NONE, heatPump: true };
    const flat = lifecycleCarbon(CARBON, COSTS, devices, SIZES, 3_800, 4_000);
    const cleaner = lifecycleCarbon(CARBON, COSTS, devices, SIZES, 3_800, 4_000, {
      gridKg: 2_000,
      baselineGridKg: 500,
      factors: Array.from({ length: 20 }, (_, year) => Math.max(0.2, 1 - year * 0.1)),
    });
    expect(cleaner.reductionKg).toBeGreaterThan(flat.reductionKg);
    expect(cleaner.paybackYears!).toBeLessThan(flat.paybackYears ?? Infinity);
  });
});
