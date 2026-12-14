import type { ApplianceLoadParams } from "./devices/appliance-load.ts";
import type { BatteryCoupling, BatteryParams } from "./devices/battery.ts";
import type { BuildingParams } from "./devices/building.ts";
import type { ElectricVehicleParams } from "./devices/electric-vehicle.ts";
import type { HeatPumpParams } from "./devices/heat-pump.ts";
import type { HotWaterParams } from "./devices/hot-water.ts";
import type { SolarParams } from "./devices/solar.ts";

/** A heat pump with the building it heats and the hot water cylinder it reheats. */
export interface HeatingParams {
  readonly heatPump: HeatPumpParams;
  readonly building: BuildingParams;
  readonly hotWater: HotWaterParams;
}

/**
 * The home's connection to the grid. Import is limited by the supply's main fuse; export by
 * what the network operator allows (in Great Britain, 3.68 kW on a single phase without
 * prior approval, under Engineering Recommendation G98), often enforced by the inverter.
 * The two limits are usually different.
 */
export interface GridConnectionParams {
  /** Most power the home can draw from the grid, kW. */
  readonly importKW: number;
  /** Most power the home may send to the grid, kW. 0 means no export is allowed. */
  readonly exportKW: number;
}

/**
 * Everything that describes one household's energy system. A device set to
 * null is not installed. Without a heat pump, space heating and hot water
 * come from outside the electricity system and are not modelled yet.
 */
export interface HouseholdConfig {
  readonly grid: GridConnectionParams;
  readonly applianceLoad: ApplianceLoadParams;
  readonly solar: SolarParams | null;
  readonly battery: BatteryParams | null;
  readonly heating: HeatingParams | null;
  readonly ev: ElectricVehicleParams | null;
}

/*
 * Default device parameters. Every figure is an illustrative placeholder for
 * a typical UK home, not a sourced value. They live in one place so they are
 * easy to see and change.
 */

/** An 80 A single-phase supply (80 A × 230 V) with the G98 export limit (16 A × 230 V). */
export const DEFAULT_GRID_CONNECTION: GridConnectionParams = {
  importKW: 18.4,
  exportKW: 3.68,
};

export const DEFAULT_APPLIANCE_LOAD: ApplianceLoadParams = {
  annualKWh: 2_700,
  seasonalSwing: 0.15,
};

export const DEFAULT_SOLAR: SolarParams = {
  peakKW: 4,
  inverterKW: 4,
  inverterEfficiency: 0.96,
  rectifierEfficiency: 0.96,
  storesClippedSolar: true,
  temperatureCoefficientPerC: -0.004,
  nominalCellTemperatureC: 45,
};

/** An AC-coupled battery: 90% round trip, including its own inverter. */
export const DEFAULT_BATTERY: BatteryParams = {
  coupling: "ac",
  capacityKWh: 10,
  powerKW: 5,
  roundTripEfficiency: 0.9,
  reserveFraction: 0.1,
};

/**
 * The same battery, DC-coupled to the solar panels. It has the same cells and
 * the same conversion efficiencies as the AC-coupled one, so a grid-to-grid
 * round trip loses exactly the same: AC to DC on the way in, DC to AC on the
 * way out, either way. Here those conversions happen in the shared inverter
 * and are counted there, so the battery's own round trip covers the cells
 * alone: the AC figure with the two conversions divided back out,
 * 0.9 / (0.96 × 0.96) ≈ 0.977.
 */
export const DEFAULT_DC_BATTERY: BatteryParams = {
  ...DEFAULT_BATTERY,
  coupling: "dc",
  roundTripEfficiency:
    DEFAULT_BATTERY.roundTripEfficiency /
    (DEFAULT_SOLAR.rectifierEfficiency * DEFAULT_SOLAR.inverterEfficiency),
};

export const DEFAULT_HEATING: HeatingParams = {
  heatPump: {
    maxThermalKW: 8,
    spaceFlowTemperatureC: 45,
    hotWaterFlowTemperatureC: 55,
    // Chosen so the default home's seasonal COP, including the immersion heater's legionella
    // cycles, is about 2.8 on the default synthetic year: the median for air-source heat pumps
    // in the UK Electrification of Heat trial (Energy Systems Catapult, 2023). 0.45 gave about 3.6.
    carnotFraction: 0.35,
    minCop: 1.5,
    maxCop: 5,
  },
  building: {
    heatLossWPerK: 180,
    thermalMassKWhPerK: 20,
    daySetpointC: 20,
    nightSetpointC: 17,
    dayStartSlot: 14, // 07:00
    dayEndSlot: 44, // 22:00
    otherGainsKW: 0.25,
    maxPreHeatC: 1,
  },
  hotWater: {
    volumeLitres: 200,
    setpointC: 50,
    coldWaterC: 10,
    dailyUseKWh: 4, // about 2.4 people
    standingLossKWhPerDay: 1.5,
    reheatBelowFraction: 0.6,
    legionellaTemperatureC: 60,
    legionellaIntervalDays: 7,
    immersionKW: 3,
  },
};

export const DEFAULT_EV: ElectricVehicleParams = {
  batteryKWh: 60,
  chargerKW: 7,
  chargingEfficiency: 0.9,
  kWhPerKm: 0.19,
  // All of a year's driving falls on weekdays. An average car in England was driven about
  // 7,100 miles in 2025 (DfT National Travel Survey, NTS0901): 11,400 km over 261 weekdays.
  weekdayKm: 44,
  departureSlot: 16, // 08:00
  returnSlot: 36, // 18:00
  targetFraction: 0.8,
};

/** Which of the optional devices a household has. */
export interface DeviceSelection {
  readonly solar: boolean;
  readonly battery: boolean;
  readonly heatPump: boolean;
  readonly ev: boolean;
}

/**
 * A household with the default parameters for the selected devices. A
 * DC-coupled battery needs solar panels to share an inverter with.
 */
export function defaultHousehold(
  devices: DeviceSelection,
  batteryCoupling: BatteryCoupling = "ac",
): HouseholdConfig {
  const battery = batteryCoupling === "dc" ? DEFAULT_DC_BATTERY : DEFAULT_BATTERY;
  return {
    grid: DEFAULT_GRID_CONNECTION,
    applianceLoad: DEFAULT_APPLIANCE_LOAD,
    solar: devices.solar ? DEFAULT_SOLAR : null,
    battery: devices.battery ? battery : null,
    heating: devices.heatPump ? DEFAULT_HEATING : null,
    ev: devices.ev ? DEFAULT_EV : null,
  };
}

/** All 15 combinations of solar, battery, heat pump and EV with at least one device. */
export function deviceCombinations(): DeviceSelection[] {
  const combinations: DeviceSelection[] = [];
  for (let mask = 1; mask < 16; mask++) {
    combinations.push({
      solar: (mask & 1) !== 0,
      battery: (mask & 2) !== 0,
      heatPump: (mask & 4) !== 0,
      ev: (mask & 8) !== 0,
    });
  }
  return combinations;
}
