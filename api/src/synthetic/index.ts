import { type Conditions, stepsInYear } from "@rtn/domain";
import type { ConditionsProvider, ConditionsRequest, TariffKind } from "#src/provider.ts";
import { generateCarbonIntensity, type CarbonParams } from "./carbon.ts";
import {
  DEFAULT_CARBON,
  DEFAULT_DYNAMIC_TARIFF,
  DEFAULT_ECONOMY_7_TARIFF,
  DEFAULT_EV_TARIFF,
  DEFAULT_FLAT_TARIFF,
  DEFAULT_HEAT_PUMP_TARIFF,
  DEFAULT_SEED,
  DEFAULT_SOLAR_TARIFF,
  DEFAULT_WEATHER,
  DEFAULT_YEAR,
} from "./defaults.ts";
import {
  dynamicTariff,
  flatTariff,
  timeOfUseTariff,
  type BandedExportTariffParams,
  type DynamicTariffParams,
  type FlatTariffParams,
  type Tariff,
  type TimeOfUseTariffParams,
} from "./tariffs.ts";
import { generateWeather, type WeatherParams } from "./weather.ts";

/** Settings for the synthetic generators beyond what a ConditionsRequest carries. */
export interface SyntheticOptions {
  /** Same seed, same year of data. */
  readonly seed: number;
  readonly weather?: Partial<Omit<WeatherParams, "latitudeDeg" | "longitudeDeg" | "plane">>;
  readonly carbon?: Partial<CarbonParams>;
  readonly flatTariff?: Partial<FlatTariffParams>;
  readonly economy7Tariff?: Partial<TimeOfUseTariffParams>;
  readonly heatPumpTariff?: Partial<TimeOfUseTariffParams>;
  readonly evTariff?: Partial<TimeOfUseTariffParams>;
  readonly solarTariff?: Partial<BandedExportTariffParams>;
  readonly dynamicTariff?: Partial<DynamicTariffParams>;
}

/** The default request: the default year, site, south-facing panels and a flat tariff. */
export const DEFAULT_REQUEST: ConditionsRequest = {
  year: DEFAULT_YEAR,
  latitudeDeg: DEFAULT_WEATHER.latitudeDeg,
  longitudeDeg: DEFAULT_WEATHER.longitudeDeg,
  plane: DEFAULT_WEATHER.plane,
  tariff: "flat",
};

/**
 * A year of synthetic weather and grid carbon: everything in a year of
 * conditions except the tariff. Every tariff in a year shares one, so it can
 * be generated once and priced every way.
 */
export interface SyntheticYear {
  readonly year: number;
  readonly steps: number;
  readonly temperatureC: Float32Array;
  readonly irradianceWm2: Float32Array;
  readonly carbonGPerKWh: Float32Array;
}

/** Generate a year of weather and carbon. Deterministic for a given request and options; ignores the request's tariff. */
export function generateSyntheticYear(
  request: Omit<ConditionsRequest, "tariff"> = DEFAULT_REQUEST,
  options: SyntheticOptions = { seed: DEFAULT_SEED },
): SyntheticYear {
  const weather = generateWeather(request.year, options.seed, {
    ...DEFAULT_WEATHER,
    ...options.weather,
    latitudeDeg: request.latitudeDeg,
    longitudeDeg: request.longitudeDeg,
    plane: request.plane,
  });
  const carbonGPerKWh = generateCarbonIntensity(options.seed, weather.globalHorizontalWm2, {
    ...DEFAULT_CARBON,
    ...options.carbon,
  });
  return {
    year: request.year,
    steps: stepsInYear(request.year),
    temperatureC: weather.temperatureC,
    irradianceWm2: weather.irradianceWm2,
    carbonGPerKWh,
  };
}

/**
 * Price a year of weather and carbon on a tariff, making a full year of
 * conditions. The conditions share the year's series rather than copying them.
 */
export function withTariff(
  year: SyntheticYear,
  kind: TariffKind,
  options: Omit<SyntheticOptions, "seed" | "weather" | "carbon"> = {},
): Conditions {
  let tariff: Tariff;
  switch (kind) {
    case "flat":
      tariff = flatTariff(year.steps, { ...DEFAULT_FLAT_TARIFF, ...options.flatTariff });
      break;
    case "economy-7":
      tariff = timeOfUseTariff(
        year.steps,
        { ...DEFAULT_ECONOMY_7_TARIFF, ...options.economy7Tariff },
        "Economy 7",
      );
      break;
    case "heat-pump":
      tariff = timeOfUseTariff(
        year.steps,
        { ...DEFAULT_HEAT_PUMP_TARIFF, ...options.heatPumpTariff },
        "Heat pump",
      );
      break;
    case "ev":
      tariff = timeOfUseTariff(year.steps, { ...DEFAULT_EV_TARIFF, ...options.evTariff }, "EV");
      break;
    case "solar":
      tariff = timeOfUseTariff(
        year.steps,
        { ...DEFAULT_SOLAR_TARIFF, ...options.solarTariff },
        "Solar",
      );
      break;
    case "dynamic":
      tariff = dynamicTariff(year.carbonGPerKWh, {
        ...DEFAULT_DYNAMIC_TARIFF,
        ...options.dynamicTariff,
      });
      break;
  }
  return {
    year: year.year,
    steps: year.steps,
    temperatureC: year.temperatureC,
    irradianceWm2: year.irradianceWm2,
    carbonGPerKWh: year.carbonGPerKWh,
    importPencePerKWh: tariff.importPencePerKWh,
    exportPencePerKWh: tariff.exportPencePerKWh,
    standingChargePencePerDay: tariff.standingChargePencePerDay,
  };
}

/** Generate a full year of synthetic conditions. Deterministic for a given request and options. */
export function generateSyntheticConditions(
  request: ConditionsRequest = DEFAULT_REQUEST,
  options: SyntheticOptions = { seed: DEFAULT_SEED },
): Conditions {
  return withTariff(generateSyntheticYear(request, options), request.tariff, options);
}

/** A ConditionsProvider backed by the synthetic generators. */
export function createSyntheticProvider(
  options: SyntheticOptions = { seed: DEFAULT_SEED },
): ConditionsProvider {
  return {
    getConditions: (request) => Promise.resolve(generateSyntheticConditions(request, options)),
  };
}

export * from "./carbon.ts";
export * from "./defaults.ts";
export * from "./extremes.ts";
export * from "./random.ts";
export * from "./solar.ts";
export * from "./tariffs.ts";
export * from "./weather.ts";
