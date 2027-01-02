import { describe, expect, it } from "vite-plus/test";
import {
  type FossilParams,
  gasHeating,
  gasUnitPrices,
  petrolDriving,
} from "#src/baseline/fossil.ts";
import { SelfConsumptionStrategy } from "#src/control/self-consumption.ts";
import { STEPS_PER_DAY, isWeekend } from "#src/shared/time.ts";
import { weekdayCommute } from "#src/simulation/devices/vehicle-use.ts";
import { simulate } from "#src/simulation/engine.ts";
import { roughYear, smoothYear } from "../test-conditions.ts";
import {
  TEST_APPLIANCE_LOAD,
  TEST_FOSSIL,
  TEST_HEATING,
  testHousehold,
} from "../test-household.ts";

const YEARS = [
  ["smooth", smoothYear("flat")],
  ["rough", roughYear()],
] as const;

/** Fuel settings to check the rules across, rather than only the defaults. */
const FOSSIL_VARIANTS: FossilParams[] = [
  TEST_FOSSIL,
  {
    boiler: { efficiency: 0.7, maxOutputKW: 12 },
    car: { litresPer100Km: 9 },
    prices: {
      gasPencePerKWh: 6,
      gasStandingChargePencePerDay: 40,
      scrapGasStandingCharge: false,
      petrolPencePerLitre: 140,
      typicalGasKWhPerYear: 14_000,
    },
    carbon: { gasKgPerKWh: 0.2, petrolKgPerLitre: 2.3 },
  },
  {
    boiler: { efficiency: 0.95, maxOutputKW: 30 },
    car: { litresPer100Km: 4.5 },
    prices: {
      gasPencePerKWh: 15,
      gasStandingChargePencePerDay: 20,
      scrapGasStandingCharge: true,
      petrolPencePerLitre: 190,
      typicalGasKWhPerYear: 9_000,
    },
    carbon: { gasKgPerKWh: 0.18, petrolKgPerLitre: 2 },
  },
];

describe.each(YEARS)("gas heating: %s year", (_, conditions) => {
  const { building, hotWater } = TEST_HEATING;
  const days = conditions.steps / STEPS_PER_DAY;

  it("burns the heat it delivers divided by the boiler's efficiency, and prices and counts carbon on that gas", () => {
    for (const fossil of FOSSIL_VARIANTS) {
      const heating = gasHeating(TEST_APPLIANCE_LOAD, building, hotWater, fossil, conditions);
      expect(heating.heatDeliveredKWh).toBeGreaterThan(0);
      expect(heating.amount).toBeCloseTo(heating.heatDeliveredKWh / fossil.boiler.efficiency, 6);
      const prices = gasUnitPrices(fossil.prices);
      expect(heating.costPence).toBeCloseTo(
        heating.amount * prices.pencePerKWh + days * prices.standingChargePencePerDay,
        6,
      );
      expect(heating.carbonKg).toBeCloseTo(heating.amount * fossil.carbon.gasKgPerKWh, 6);
    }
  });

  it("moves a scrapped standing charge onto the unit rate, spread over a typical home's gas", () => {
    const kept = { ...TEST_FOSSIL.prices, scrapGasStandingCharge: false };
    const scrapped = { ...kept, scrapGasStandingCharge: true };
    expect(gasUnitPrices(kept)).toEqual({
      pencePerKWh: kept.gasPencePerKWh,
      standingChargePencePerDay: kept.gasStandingChargePencePerDay,
    });
    expect(gasUnitPrices(scrapped).standingChargePencePerDay).toBe(0);
    // About 0.94p/kWh at 29.65p a day.
    expect(gasUnitPrices(scrapped).pencePerKWh - kept.gasPencePerKWh).toBeCloseTo(
      (kept.gasStandingChargePencePerDay * 365) / TEST_FOSSIL.prices.typicalGasKWhPerYear,
      9,
    );
    const heating = gasHeating(
      TEST_APPLIANCE_LOAD,
      building,
      hotWater,
      { ...TEST_FOSSIL, prices: scrapped },
      conditions,
    );
    expect(heating.monthlyStandingChargePence.every((pence) => pence === 0)).toBe(true);
  });

  it("delivers the same heat as a heat pump with the same output, because both serve the same home", () => {
    const heatPumpKW = TEST_HEATING.heatPump.maxThermalKW;
    const boiler = { ...TEST_FOSSIL, boiler: { efficiency: 0.9, maxOutputKW: heatPumpKW } };
    const gas = gasHeating(TEST_APPLIANCE_LOAD, building, hotWater, boiler, conditions);
    // No solar, so no top-ups from spare solar, and no legionella cycle: the heat pump then
    // serves only the demand the boiler serves.
    const withHeatPump = testHousehold({
      solar: false,
      battery: false,
      heatPump: true,
      ev: false,
    });
    const household = {
      ...withHeatPump,
      heating: {
        ...withHeatPump.heating!,
        hotWater: { ...withHeatPump.heating!.hotWater, legionellaIntervalDays: 0 },
      },
    };
    const record = simulate(household, conditions, new SelfConsumptionStrategy());
    const heatPumpHeat = record.heatDeliveredKWh.reduce((total, value) => total + value, 0);
    // The engine records in single precision, so allow a small relative difference.
    expect(Math.abs(gas.heatDeliveredKWh - heatPumpHeat) / heatPumpHeat).toBeLessThan(1e-4);
  });

  it("never delivers less heat with a bigger boiler", () => {
    const delivered = [4, 8, 16, 32].map(
      (maxOutputKW) =>
        gasHeating(
          TEST_APPLIANCE_LOAD,
          building,
          hotWater,
          { ...TEST_FOSSIL, boiler: { efficiency: 0.9, maxOutputKW } },
          conditions,
        ).heatDeliveredKWh,
    );
    delivered
      .slice(1)
      .forEach((heat, index) => expect(heat).toBeGreaterThanOrEqual(delivered[index]! - 1e-6));
  });
});

describe.each(YEARS)("petrol driving: %s year", (_, conditions) => {
  const days = conditions.steps / STEPS_PER_DAY;
  const week = weekdayCommute(16, 36);
  let weekdays = 0;
  for (let day = 0; day < days; day++) if (!isWeekend(conditions.year, day)) weekdays++;

  it("drives every weekday, and prices and counts carbon on the fuel used", () => {
    for (const fossil of FOSSIL_VARIANTS) {
      for (const tripKm of [0, 12, 40, 150]) {
        const driving = petrolDriving({ tripKm, week }, fossil, conditions);
        expect(driving.amount).toBeCloseTo(
          (weekdays * tripKm * fossil.car.litresPer100Km) / 100,
          9,
        );
        expect(driving.costPence).toBeCloseTo(
          driving.amount * fossil.prices.petrolPencePerLitre,
          6,
        );
        expect(driving.carbonKg).toBeCloseTo(driving.amount * fossil.carbon.petrolKgPerLitre, 6);
      }
    }
  });

  it("makes no trip on a day at home, and one on a weekend day out", () => {
    const litres = (homeDays: readonly number[]) =>
      petrolDriving(
        {
          tripKm: 40,
          week: week.map((day, weekday) => ({ ...day, homeAllDay: homeDays.includes(weekday) })),
        },
        TEST_FOSSIL,
        conditions,
      ).amount;
    const [usual, mondayHome, saturdayOut, never] = [[0, 6], [0, 1, 6], [0], [0, 1, 2, 3, 4, 5, 6]];
    expect(litres(mondayHome!) / litres(usual!)).toBeCloseTo(4 / 5, 2);
    expect(litres(saturdayOut!) / litres(usual!)).toBeCloseTo(6 / 5, 2);
    expect(litres(never!)).toBe(0);
  });

  it("counts a full year's worth of weekdays", () => {
    expect(weekdays).toBeGreaterThanOrEqual(260);
    expect(weekdays).toBeLessThanOrEqual(262);
  });
});
