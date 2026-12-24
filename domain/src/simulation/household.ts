import type { ApplianceLoadParams } from "./devices/appliance-load.ts";
import type { BatteryParams } from "./devices/battery.ts";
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
  /** True once the home cooks with electricity alone. Left out, it keeps today's cooker. */
  readonly electricCooking?: boolean;
  readonly solar: SolarParams | null;
  readonly battery: BatteryParams | null;
  readonly heating: HeatingParams | null;
  readonly ev: ElectricVehicleParams | null;
}

/**
 * A battery's settings when DC-coupled to the solar panels, from its settings
 * AC-coupled. It has the same cells and the same conversion efficiencies, so
 * a grid-to-grid round trip loses exactly the same: AC to DC on the way in,
 * DC to AC on the way out, either way. DC-coupled, those conversions happen
 * in the shared solar inverter and are counted there, so the battery's own
 * round trip covers the cells alone: the AC figure with the two conversions
 * divided back out (0.9 / (0.96 × 0.96) ≈ 0.977, for example).
 */
export function dcCoupledBattery(ac: BatteryParams, solar: SolarParams): BatteryParams {
  return {
    ...ac,
    coupling: "dc",
    roundTripEfficiency:
      ac.roundTripEfficiency / (solar.rectifierEfficiency * solar.inverterEfficiency),
  };
}

/** Which of the optional devices a household has. */
export interface DeviceSelection {
  readonly solar: boolean;
  readonly battery: boolean;
  readonly heatPump: boolean;
  readonly ev: boolean;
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
