/**
 * Everything the page lets you change before a run, and how it becomes a
 * scenario for the worker pool. Starts from the defaults of the dataset the
 * page loaded, so an untouched page runs the default case.
 */
import {
  type BandedExportTariffParams,
  type CarbonParams,
  type Defaults,
  type DynamicTariffParams,
  type FlatTariffParams,
  type TariffKind,
  type TimeOfUseTariffParams,
  type WeatherParams,
  DEFAULT_SEED,
  canTakeTariff,
} from "@rtn/api";
import {
  type ApplianceLoadParams,
  type BatteryCoupling,
  type BatteryParams,
  type BuildingParams,
  type DeviceSelection,
  type DeviceSizes,
  type ElectricVehicleParams,
  type EmbodiedCarbonParams,
  type FossilParams,
  type GridConnectionParams,
  type GridPathway,
  type GridPathwayData,
  type HeatPumpParams,
  type HotWaterParams,
  type HouseholdConfig,
  type LifetimeCostParams,
  type SolarParams,
  DEFAULT_GRID_PATHWAY,
} from "@rtn/domain";
import type { Scenario, StrategyName } from "@rtn/worker";
import { type BatterySizing, DEFAULT_BATTERY_SIZING } from "./battery-sizes.ts";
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
  /** The sizes a ranking tries the battery at; its capacity above is then left aside. */
  readonly batterySizing: BatterySizing;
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
  /** The gas boiler and petrol vehicle each run is compared against. */
  readonly fossil: FossilParams;
  /** A home that cooks with gas switches to electric cooking when it gets a heat pump. */
  readonly electrifyCooking: boolean;
  /**
   * A home with a heat pump has its gas supply cut off, saving the standing
   * charge, unless it still cooks with gas.
   */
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
  /** Each pathway's carbon intensity, year by year: data, not changed on the page. */
  readonly gridPathways: GridPathwayData;
  /** The calendar year the years compared start in: the simulated grid is that year's. */
  readonly startYear: number;
}

/** The most years of weather a ranking can run over. */
export const MAX_WEATHER_YEARS = 100;

/** The default household, offered every device, on the default synthetic year. */
export function defaultInputs(defaults: Defaults): Inputs {
  const { latitudeDeg, longitudeDeg, plane, ...weather } = defaults.weather;
  return {
    devices: { solar: true, battery: true, heatPump: true, ev: true },
    batteryCoupling: "ac",
    grid: defaults.grid,
    applianceLoad: defaults.applianceLoad,
    solar: defaults.solar,
    battery: defaults.battery,
    batterySizing: DEFAULT_BATTERY_SIZING,
    heatPump: defaults.heating.heatPump,
    building: defaults.heating.building,
    hotWater: defaults.heating.hotWater,
    ev: defaults.ev,
    site: { year: defaults.year, latitudeDeg, longitudeDeg, ...plane },
    weather,
    carbon: defaults.carbon,
    tariff: "flat",
    flatTariff: defaults.flatTariff,
    economy7Tariff: defaults.economy7Tariff,
    heatPumpTariff: defaults.heatPumpTariff,
    evTariff: defaults.evTariff,
    solarTariff: defaults.solarTariff,
    dynamicTariff: defaults.dynamicTariff,
    strategy: "self-consumption",
    fossil: defaults.fossil,
    // Cooking would otherwise be all that keeps a heat pump home on gas.
    electrifyCooking: true,
    // A heat pump home usually has its gas supply cut off, saving the standing charge.
    disconnectGas: true,
    seed: DEFAULT_SEED,
    // Enough years for the yearly range and box plots to mean something.
    weatherYears: 20,
    costs: defaults.lifetimeCosts,
    embodied: defaults.embodiedCarbon,
    gridPathway: DEFAULT_GRID_PATHWAY,
    gridPathways: defaults.gridPathways,
    startYear: new Date().getFullYear(),
  };
}

const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

/** `after`, but with whatever in `now` is no longer as it was in `before`. A list counts as one value. */
function keepChanges(before: unknown, now: unknown, after: unknown): unknown {
  if (isRecord(before) && isRecord(now) && isRecord(after))
    return Object.fromEntries(
      Object.entries(after).map(([key, value]) => [
        key,
        key in before && key in now ? keepChanges(before[key], now[key], value) : value,
      ]),
    );
  return JSON.stringify(now) === JSON.stringify(before) ? after : now;
}

/**
 * Move the inputs from one set of defaults to another, such as another
 * release's. Whatever was changed on the page stays as it was set.
 */
export function withDefaults(inputs: Inputs, before: Defaults, after: Defaults): Inputs {
  return keepChanges(defaultInputs(before), inputs, defaultInputs(after)) as Inputs;
}

/**
 * Switch the battery between AC and DC coupling. The round-trip efficiency
 * means something different for each (see dcCoupledBattery), so the
 * battery's settings go back to that coupling's defaults.
 */
export function withBatteryCoupling(
  inputs: Inputs,
  coupling: BatteryCoupling,
  defaults: Defaults,
): Inputs {
  return {
    ...inputs,
    batteryCoupling: coupling,
    battery: coupling === "dc" ? defaults.dcBattery : defaults.battery,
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

/** Whether a setup with these devices moves the home from gas to electric cooking. */
export function switchesCooking(
  {
    electrifyCooking,
    applianceLoad: { cooking },
  }: Pick<Inputs, "electrifyCooking" | "applianceLoad">,
  devices: DeviceSelection,
): boolean {
  return devices.heatPump && electrifyCooking && cooking.energy[cooking.today].gasKWh > 0;
}

export function toHousehold(inputs: Inputs): HouseholdConfig {
  const { devices } = inputs;
  return {
    grid: inputs.grid,
    applianceLoad: inputs.applianceLoad,
    electricCooking: switchesCooking(inputs, devices),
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
 * ticked, as a household not considering an EV is not comparing vehicles.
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
