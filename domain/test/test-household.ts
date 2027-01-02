/**
 * A made-up household for the domain tests: every device's settings, the
 * fossil baseline, costs, embodied carbon and the grid pathways.
 *
 * Why not use the defaults from the dataset? The domain package must not
 * depend on api or on the data, and the domain tests should not move when
 * the defaults are updated or tailored to a household. The figures here were
 * copied from the dataset's first release, so they are realistic, but they
 * are fixed: a change to the data never changes these tests. (The tests in
 * api/test/integration run the engine on the dataset's own defaults.)
 */
import type { EmbodiedCarbonParams } from "#src/economics/lifecycle-carbon.ts";
import type { LifetimeCostParams } from "#src/economics/lifetime-costs.ts";
import type { GridPathwayData } from "#src/economics/grid-pathways.ts";
import type { FossilParams } from "#src/baseline/fossil.ts";
import type { ApplianceLoadParams } from "#src/simulation/devices/appliance-load.ts";
import type { BatteryCoupling, BatteryParams } from "#src/simulation/devices/battery.ts";
import type { ElectricVehicleParams } from "#src/simulation/devices/electric-vehicle.ts";
import { weekdayCommute } from "#src/simulation/devices/vehicle-use.ts";
import type { SolarParams } from "#src/simulation/devices/solar.ts";
import {
  type DeviceSelection,
  type GridConnectionParams,
  type HeatingParams,
  type HouseholdConfig,
  dcCoupledBattery,
} from "#src/simulation/household.ts";

export const TEST_GRID_CONNECTION: GridConnectionParams = {
  importKW: 18.4,
  exportKW: 3.68,
};

/** An hourly profile as half-hours: each hour's value twice. */
const eachTwice = (hourly: readonly number[]) => hourly.flatMap((value) => [value, value]);

export const TEST_APPLIANCE_LOAD: ApplianceLoadParams = {
  annualKWh: 2700,
  seasonalSwing: 0.15,
  weekdayHalfHourly: eachTwice([
    0.5, 0.45, 0.42, 0.4, 0.4, 0.45, 0.7, 1.2, 1.1, 0.8, 0.7, 0.7, 0.8, 0.75, 0.7, 0.75, 0.95, 1.4,
    1.7, 1.6, 1.4, 1.2, 0.9, 0.65,
  ]),
  weekendHalfHourly: eachTwice([
    0.55, 0.45, 0.42, 0.4, 0.4, 0.42, 0.5, 0.7, 1, 1.2, 1.2, 1.2, 1.3, 1.2, 1.1, 1, 1.1, 1.4, 1.6,
    1.5, 1.35, 1.2, 1, 0.7,
  ]),
  // An all-electric cooker, so the home burns gas for heating alone unless a test says otherwise.
  cooking: {
    today: "electric",
    energy: {
      electric: { electricKWh: 400, gasKWh: 0 },
      mixed: { electricKWh: 200, gasKWh: 350 },
      gas: { electricKWh: 0, gasKWh: 700 },
    },
    weekdayHourly: [0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 2, 1, 0, 0, 2, 5, 4, 2, 0, 0, 0, 0],
    weekendHourly: [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 1, 2, 4, 2, 0, 0, 2, 5, 4, 2, 0, 0, 0, 0],
    shareOfLoadShape: 0.08,
  },
};

export const TEST_SOLAR: SolarParams = {
  peakKW: 4,
  inverterKW: 4,
  inverterEfficiency: 0.96,
  rectifierEfficiency: 0.96,
  storesClippedSolar: true,
  temperatureCoefficientPerC: -0.004,
  nominalCellTemperatureC: 45,
};

/** An AC-coupled battery, whose round trip includes its own inverter. */
export const TEST_BATTERY: BatteryParams = {
  coupling: "ac",
  capacityKWh: 10,
  powerKW: 5,
  roundTripEfficiency: 0.9,
  reserveFraction: 0.1,
};

/** The same battery DC-coupled to the panels: see dcCoupledBattery. */
export const TEST_DC_BATTERY: BatteryParams = dcCoupledBattery(TEST_BATTERY, TEST_SOLAR);

export const TEST_HEATING: HeatingParams = {
  heatPump: {
    maxThermalKW: 8,
    spaceFlowTemperatureC: 45,
    hotWaterFlowTemperatureC: 55,
    carnotFraction: 0.35,
    minCop: 1.5,
    maxCop: 5,
  },
  building: {
    heatLossWPerK: 180,
    thermalMassKWhPerK: 20,
    daySetpointC: 20,
    nightSetpointC: 17,
    dayStartSlot: 14,
    dayEndSlot: 44,
    otherGainsKW: 0.25,
    maxPreHeatC: 1,
  },
  hotWater: {
    volumeLitres: 200,
    setpointC: 50,
    coldWaterC: 10,
    dailyUseKWh: 4,
    standingLossKWhPerDay: 1.5,
    reheatBelowTemperatureC: 34,
    legionellaTemperatureC: 60,
    legionellaIntervalDays: 7,
    legionellaStartSlot: 6,
    immersionKW: 3,
  },
};

export const TEST_EV: ElectricVehicleParams = {
  batteryKWh: 60,
  chargerKW: 7,
  chargingEfficiency: 0.9,
  kWhPerKm: 0.19,
  // 44 km on each of the 261 weekdays of 2025.
  kmPerYear: 44 * 261,
  week: weekdayCommute(16, 36),
  targetFraction: 0.8,
};

export const TEST_FOSSIL: FossilParams = {
  boiler: {
    efficiency: 0.85,
    maxOutputKW: 24,
  },
  car: {
    litresPer100Km: 6.5,
  },
  prices: {
    gasPencePerKWh: 10.96,
    gasStandingChargePencePerDay: 29.65,
    scrapGasStandingCharge: false,
    petrolPencePerLitre: 164,
    typicalGasKWhPerYear: 11500,
  },
  carbon: {
    gasKgPerKWh: 0.18231,
    petrolKgPerLitre: 2.075,
  },
};

export const TEST_LIFETIME_COSTS: LifetimeCostParams = {
  solar: {
    pricePounds: 6800,
    vatRate: 0,
    lifetimeYears: 25,
    inverterReplacementPounds: 1000,
    inverterLifetimeYears: 12,
  },
  battery: {
    fixedPounds: 1500,
    perKWhPounds: 450,
    withSolarSavingPounds: 0,
    vatRate: 0,
    lifetimeYears: 12,
  },
  heatPump: {
    pricePounds: 13000,
    replacementPounds: 5000,
    vatRate: 0,
    lifetimeYears: 18,
    grantApplied: true,
    grantPounds: 7500,
  },
  cooking: { hobPounds: 400, ovenPounds: 500, workPounds: 700 },
  charger: {
    pricePounds: 1000,
    lifetimeYears: 10,
  },
  ev: {
    pricePounds: 38500,
    petrolPricePounds: 35000,
    depreciationRate: 0.2,
    petrolDepreciationRate: 0.15,
    premiumFalls: false,
    priceParityAfterYears: 4,
    bought: "new",
    ageWhenBoughtYears: 3,
    lifetimeYears: 12,
    grantApplied: true,
    grantPounds: 1500,
    mileageChargePencePerMile: 3,
    mileageChargeFromYears: 1.25,
  },
  avoided: {
    boilerPounds: 3000,
    boilerLifetimeYears: 15,
    boilerAgeYears: 8,
  },
  includeEvPremium: true,
  periodYears: 20,
  energyPriceRise: 0.02,
  discountRate: 0.03,
};

export const TEST_EMBODIED_CARBON: EmbodiedCarbonParams = {
  solarKgPerKWp: 1000,
  inverterKg: 150,
  batteryKgPerKWh: 80,
  heatPumpKg: 1600,
  chargerKg: 65,
  evKg: 6500,
  evBatteryKgPerKWh: 73,
  hobKg: 100,
  ovenKg: 430,
  boilerKg: 300,
  petrolCarKg: 7200,
  carWorkingLifeYears: 16,
  todaysCarAgeYears: 6,
};

/** NESO's Future Energy Scenarios 2025 pathways, as in the dataset when this file was written. */
export const TEST_GRID_PATHWAYS: GridPathwayData = {
  firstYear: 2024,
  intensity: {
    "holistic-transition": [
      117.9, 51.1, 40.6, 31.6, 37.7, 27.7, 14.3, 11.2, 6.9, 6.5, 6.2, 5.6, 5.1, 4.2, 4.3, 3.6, 2,
      1.9, 1.8, 1.9, 1.9, 1.6, 1.5, 1.4, 1.4, 1.2, 1.2,
    ],
    "electric-engagement": [
      117.9, 52.8, 42.5, 31.9, 33.4, 27, 15.6, 10.5, 9.3, 11.2, 12.3, 9.9, 7.3, 5.3, 4.3, 3.5, 2.1,
      2, 1.8, 2, 1.7, 1.8, 1.9, 1.6, 1.6, 1.5, 1.5,
    ],
    "hydrogen-evolution": [
      117.9, 54.1, 46.7, 37.8, 42.5, 36.6, 24, 14.4, 9.2, 8, 7, 5.2, 3.7, 3.5, 3.4, 3, 2.6, 2.9,
      2.9, 3.6, 3.9, 3.4, 3.1, 4.1, 3.7, 4.4, 4.3,
    ],
    "falling-behind": [
      117.9, 71.1, 71.2, 80.1, 86.1, 79.6, 79.9, 54.4, 42.7, 33.1, 31.7, 31, 33, 30.4, 34.9, 35.7,
      31.4, 34.9, 35.9, 33.1, 29.8, 38.8, 38.2, 40.2, 35.7, 34.5, 30.9,
    ],
  },
};

/** A household with the test settings for the selected devices. */
export function testHousehold(
  devices: DeviceSelection,
  batteryCoupling: BatteryCoupling = "ac",
): HouseholdConfig {
  return {
    grid: TEST_GRID_CONNECTION,
    applianceLoad: TEST_APPLIANCE_LOAD,
    solar: devices.solar ? TEST_SOLAR : null,
    battery: devices.battery ? (batteryCoupling === "dc" ? TEST_DC_BATTERY : TEST_BATTERY) : null,
    heating: devices.heatPump ? TEST_HEATING : null,
    ev: devices.ev ? TEST_EV : null,
  };
}
