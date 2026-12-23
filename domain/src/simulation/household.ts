import { data } from "@rtn/data";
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
 * Default device parameters, read from the dataset in @rtn/data, where each
 * value's source or reasoning is recorded (data/values/household.json).
 */

export const DEFAULT_GRID_CONNECTION: GridConnectionParams = {
  importKW: data.number("grid.importKW"),
  exportKW: data.number("grid.exportKW"),
};

export const DEFAULT_APPLIANCE_LOAD: ApplianceLoadParams = {
  annualKWh: data.number("applianceLoad.annualKWh"),
  seasonalSwing: data.number("applianceLoad.seasonalSwing"),
};

export const DEFAULT_SOLAR: SolarParams = {
  peakKW: data.number("solar.peakKW"),
  inverterKW: data.number("solar.inverterKW"),
  inverterEfficiency: data.number("solar.inverterEfficiency"),
  rectifierEfficiency: data.number("solar.rectifierEfficiency"),
  storesClippedSolar: data.boolean("solar.storesClippedSolar"),
  temperatureCoefficientPerC: data.number("solar.temperatureCoefficientPerC"),
  nominalCellTemperatureC: data.number("solar.nominalCellTemperatureC"),
};

/** An AC-coupled battery, whose round trip includes its own inverter. */
export const DEFAULT_BATTERY: BatteryParams = {
  coupling: "ac",
  capacityKWh: data.number("battery.capacityKWh"),
  powerKW: data.number("battery.powerKW"),
  roundTripEfficiency: data.number("battery.roundTripEfficiency"),
  reserveFraction: data.number("battery.reserveFraction"),
};

/**
 * The same battery, DC-coupled to the solar panels. It has the same cells and
 * the same conversion efficiencies as the AC-coupled one, so a grid-to-grid
 * round trip loses exactly the same: AC to DC on the way in, DC to AC on the
 * way out, either way. Here those conversions happen in the shared inverter
 * and are counted there, so the battery's own round trip covers the cells
 * alone: the AC figure with the two conversions divided back out (with the
 * default figures, 0.9 / (0.96 × 0.96) ≈ 0.977).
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
    maxThermalKW: data.number("heatPump.maxThermalKW"),
    spaceFlowTemperatureC: data.number("heatPump.spaceFlowTemperatureC"),
    hotWaterFlowTemperatureC: data.number("heatPump.hotWaterFlowTemperatureC"),
    carnotFraction: data.number("heatPump.carnotFraction"),
    minCop: data.number("heatPump.minCop"),
    maxCop: data.number("heatPump.maxCop"),
  },
  building: {
    heatLossWPerK: data.number("building.heatLossWPerK"),
    thermalMassKWhPerK: data.number("building.thermalMassKWhPerK"),
    daySetpointC: data.number("building.daySetpointC"),
    nightSetpointC: data.number("building.nightSetpointC"),
    dayStartSlot: data.number("building.dayStartSlot"),
    dayEndSlot: data.number("building.dayEndSlot"),
    otherGainsKW: data.number("building.otherGainsKW"),
    maxPreHeatC: data.number("building.maxPreHeatC"),
  },
  hotWater: {
    volumeLitres: data.number("hotWater.volumeLitres"),
    setpointC: data.number("hotWater.setpointC"),
    coldWaterC: data.number("hotWater.coldWaterC"),
    dailyUseKWh: data.number("hotWater.dailyUseKWh"),
    standingLossKWhPerDay: data.number("hotWater.standingLossKWhPerDay"),
    reheatBelowFraction: data.number("hotWater.reheatBelowFraction"),
    legionellaTemperatureC: data.number("hotWater.legionellaTemperatureC"),
    legionellaIntervalDays: data.number("hotWater.legionellaIntervalDays"),
    immersionKW: data.number("hotWater.immersionKW"),
  },
};

export const DEFAULT_EV: ElectricVehicleParams = {
  batteryKWh: data.number("ev.batteryKWh"),
  chargerKW: data.number("ev.chargerKW"),
  chargingEfficiency: data.number("ev.chargingEfficiency"),
  kWhPerKm: data.number("ev.kWhPerKm"),
  weekdayKm: data.number("ev.weekdayKm"),
  departureSlot: data.number("ev.departureSlot"),
  returnSlot: data.number("ev.returnSlot"),
  targetFraction: data.number("ev.targetFraction"),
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
