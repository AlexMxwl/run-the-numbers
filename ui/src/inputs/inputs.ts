/**
 * Everything the page lets you change before a run, and how it becomes a
 * scenario for the worker pool. Starts from the same defaults the engine and
 * the synthetic generators use, so an untouched page runs the default case.
 */
import {
  DEFAULT_CARBON,
  DEFAULT_DYNAMIC_TARIFF,
  DEFAULT_ECONOMY_7_TARIFF,
  DEFAULT_EV_TARIFF,
  DEFAULT_FLAT_TARIFF,
  DEFAULT_REQUEST,
  DEFAULT_SEED,
  DEFAULT_HEAT_PUMP_TARIFF,
  DEFAULT_SOLAR_TARIFF,
  DEFAULT_WEATHER,
  canTakeTariff,
  type BandedExportTariffParams,
  type CarbonParams,
  type DynamicTariffParams,
  type FlatTariffParams,
  type TariffKind,
  type TimeOfUseTariffParams,
  type WeatherParams,
} from "@rtn/api";
import {
  DEFAULT_APPLIANCE_LOAD,
  DEFAULT_BATTERY,
  DEFAULT_DC_BATTERY,
  DEFAULT_EMBODIED_CARBON,
  DEFAULT_EV,
  DEFAULT_FOSSIL,
  DEFAULT_GRID_CONNECTION,
  DEFAULT_HEATING,
  DEFAULT_LIFETIME_COSTS,
  DEFAULT_SOLAR,
  type ApplianceLoadParams,
  type BatteryCoupling,
  type BatteryParams,
  type BuildingParams,
  type DeviceSelection,
  type DeviceSizes,
  type EmbodiedCarbonParams,
  type GridPathway,
  DEFAULT_GRID_PATHWAY,
  type ElectricVehicleParams,
  type FossilParams,
  type GridConnectionParams,
  type HeatPumpParams,
  type HotWaterParams,
  type HouseholdConfig,
  type LifetimeCostParams,
  type SolarParams,
} from "@rtn/domain";
import type { Scenario, StrategyName } from "@rtn/worker";
import { TARIFF_NAMES, tariffNeeds } from "./names.ts";

/** Where the home is and which way its panels face. */
export interface SiteInputs {
  readonly year: number;
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  readonly tiltDeg: number;
  readonly azimuthDeg: number;
  readonly albedo: number;
}

/** The weather generator's settings, less the site, which has its own group. */
export type WeatherInputs = Omit<WeatherParams, "latitudeDeg" | "longitudeDeg" | "plane">;

export interface Inputs {
  readonly devices: DeviceSelection;
  readonly batteryCoupling: BatteryCoupling;
  readonly grid: GridConnectionParams;
  readonly applianceLoad: ApplianceLoadParams;
  readonly solar: SolarParams;
  /** The battery's coupling lives in batteryCoupling; this field's own copy is ignored. */
  readonly battery: BatteryParams;
  readonly heatPump: HeatPumpParams;
  readonly building: BuildingParams;
  readonly hotWater: HotWaterParams;
  readonly ev: ElectricVehicleParams;
  readonly site: SiteInputs;
  readonly weather: WeatherInputs;
  readonly carbon: CarbonParams;
  readonly tariff: TariffKind;
  readonly flatTariff: FlatTariffParams;
  readonly economy7Tariff: TimeOfUseTariffParams;
  /** Only run for setups with a heat pump. */
  readonly heatPumpTariff: TimeOfUseTariffParams;
  /** Only run for setups with an EV. */
  readonly evTariff: TimeOfUseTariffParams;
  /** Only run for setups with solar panels. */
  readonly solarTariff: BandedExportTariffParams;
  /** Only run for setups with a battery. */
  readonly dynamicTariff: DynamicTariffParams;
  readonly strategy: StrategyName;
  /** The gas boiler and petrol car each run is compared against. */
  readonly fossil: FossilParams;
  /** A home with a heat pump has its gas supply cut off, saving the standing charge. */
  readonly disconnectGas: boolean;
  /** Same seed, same year of weather and carbon. The first of the years run. */
  readonly seed: number;
  /**
   * How many years of weather to run every setup over, at least 1. Each year
   * takes the next seed on from `seed`, and the results are the average year.
   */
  readonly weatherYears: number;
  /**
   * What each device costs to buy and keep, and the period setups are
   * compared over. Worked out from each run's yearly saving, so changing
   * these needs no new runs.
   */
  readonly costs: LifetimeCostParams;
  /**
   * The carbon of making each device. Like the costs, worked out against each
   * run's yearly carbon over the same period, so changing these needs no new runs.
   */
  readonly embodied: EmbodiedCarbonParams;
  /**
   * How the grid's carbon intensity changes over the years compared, from the
   * simulated year's. Applied to each run's yearly carbon, so changing it needs no new runs.
   */
  readonly gridPathway: GridPathway;
  /** The calendar year the years compared start in: the simulated grid is that year's. */
  readonly startYear: number;
}

/** The most years of weather a ranking can run over. */
export const MAX_WEATHER_YEARS = 100;

/** The default household, offered every device, on the default synthetic year. */
export function defaultInputs(): Inputs {
  const { latitudeDeg, longitudeDeg, plane, ...weather } = DEFAULT_WEATHER;
  return {
    devices: { solar: true, battery: true, heatPump: true, ev: true },
    batteryCoupling: "ac",
    grid: DEFAULT_GRID_CONNECTION,
    applianceLoad: DEFAULT_APPLIANCE_LOAD,
    solar: DEFAULT_SOLAR,
    battery: DEFAULT_BATTERY,
    heatPump: DEFAULT_HEATING.heatPump,
    building: DEFAULT_HEATING.building,
    hotWater: DEFAULT_HEATING.hotWater,
    ev: DEFAULT_EV,
    site: { year: DEFAULT_REQUEST.year, latitudeDeg, longitudeDeg, ...plane },
    weather,
    carbon: DEFAULT_CARBON,
    tariff: "flat",
    flatTariff: DEFAULT_FLAT_TARIFF,
    economy7Tariff: DEFAULT_ECONOMY_7_TARIFF,
    heatPumpTariff: DEFAULT_HEAT_PUMP_TARIFF,
    evTariff: DEFAULT_EV_TARIFF,
    solarTariff: DEFAULT_SOLAR_TARIFF,
    dynamicTariff: DEFAULT_DYNAMIC_TARIFF,
    strategy: "self-consumption",
    fossil: DEFAULT_FOSSIL,
    // A heat pump home usually has its gas supply cut off, saving the standing charge. Untick
    // this for one that keeps gas, for cooking say.
    disconnectGas: true,
    seed: DEFAULT_SEED,
    // Enough years for the yearly range and box plots to mean something.
    weatherYears: 20,
    costs: DEFAULT_LIFETIME_COSTS,
    embodied: DEFAULT_EMBODIED_CARBON,
    gridPathway: DEFAULT_GRID_PATHWAY,
    startYear: new Date().getFullYear(),
  };
}

/**
 * Switch the battery between AC and DC coupling. The round-trip efficiency
 * means something different for each (see DEFAULT_DC_BATTERY), so the
 * battery's settings go back to that coupling's defaults.
 */
export function withBatteryCoupling(inputs: Inputs, coupling: BatteryCoupling): Inputs {
  return {
    ...inputs,
    batteryCoupling: coupling,
    battery: coupling === "dc" ? DEFAULT_DC_BATTERY : DEFAULT_BATTERY,
  };
}

/** Reasons the inputs cannot be run as they are, in words. Empty when they can. */
export function problems(inputs: Inputs): string[] {
  const found: string[] = [];
  const { devices } = inputs;
  if (devices.battery && inputs.batteryCoupling === "dc" && !devices.solar)
    found.push("A DC-coupled battery shares the solar inverter, so it needs solar panels.");
  if (!canTakeTariff(inputs.tariff, devices)) {
    const name = TARIFF_NAMES[inputs.tariff];
    found.push(`The ${name} Tariff is only for homes with ${tariffNeeds(inputs.tariff)}.`);
  }
  return found;
}

/** The sizes each device's embodied carbon scales with, as set on the page. */
export function deviceSizes(inputs: Inputs): DeviceSizes {
  return {
    solarKWp: inputs.solar.peakKW,
    batteryKWh: inputs.battery.capacityKWh,
    evBatteryKWh: inputs.ev.batteryKWh,
  };
}

export function toHousehold(inputs: Inputs): HouseholdConfig {
  const { devices } = inputs;
  return {
    grid: inputs.grid,
    applianceLoad: inputs.applianceLoad,
    solar: devices.solar ? inputs.solar : null,
    battery: devices.battery ? { ...inputs.battery, coupling: inputs.batteryCoupling } : null,
    heating: devices.heatPump
      ? { heatPump: inputs.heatPump, building: inputs.building, hotWater: inputs.hotWater }
      : null,
    ev: devices.ev ? inputs.ev : null,
  };
}

/**
 * The scenario the worker pool runs for these inputs. `drives` says whether
 * the household's driving is counted at all: by default only when the EV is
 * ticked, as a household not considering an EV is not comparing cars.
 */
export function toScenario(inputs: Inputs, id: string, drives = inputs.devices.ev): Scenario {
  const { year, latitudeDeg, longitudeDeg, tiltDeg, azimuthDeg, albedo } = inputs.site;
  return {
    id,
    household: toHousehold(inputs),
    strategy: inputs.strategy,
    conditions: {
      year,
      latitudeDeg,
      longitudeDeg,
      plane: { tiltDeg, azimuthDeg, albedo },
      tariff: inputs.tariff,
    },
    synthetic: {
      seed: inputs.seed,
      weather: inputs.weather,
      carbon: inputs.carbon,
      flatTariff: inputs.flatTariff,
      economy7Tariff: inputs.economy7Tariff,
      heatPumpTariff: inputs.heatPumpTariff,
      evTariff: inputs.evTariff,
      solarTariff: inputs.solarTariff,
      dynamicTariff: inputs.dynamicTariff,
    },
    // The same home, heated by gas and driven on petrol. The building, cylinder and trips are
    // the ones set in their device groups, whether or not the heat pump or EV is ticked.
    baseline: {
      building: inputs.building,
      hotWater: inputs.hotWater,
      weekdayKm: inputs.ev.weekdayKm,
      drives,
      disconnectGas: inputs.disconnectGas,
      fossil: inputs.fossil,
    },
  };
}
