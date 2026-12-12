import { type Conditions, stepsInYear } from "@rtn/domain";
import type { ConditionsProvider, ConditionsRequest } from "#src/provider.ts";
import { generateCarbonIntensity, type CarbonParams } from "./carbon.ts";
import {
  DEFAULT_CARBON,
  DEFAULT_DYNAMIC_TARIFF,
  DEFAULT_FLAT_TARIFF,
  DEFAULT_SEED,
  DEFAULT_TIME_OF_USE_TARIFF,
  DEFAULT_WEATHER,
  DEFAULT_YEAR,
} from "./defaults.ts";
import {
  dynamicTariff,
  flatTariff,
  timeOfUseTariff,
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
  readonly timeOfUseTariff?: Partial<TimeOfUseTariffParams>;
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

/** Generate a full year of synthetic conditions. Deterministic for a given request and options. */
export function generateSyntheticConditions(
  request: ConditionsRequest = DEFAULT_REQUEST,
  options: SyntheticOptions = { seed: DEFAULT_SEED },
): Conditions {
  const steps = stepsInYear(request.year);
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

  let tariff: Tariff;
  switch (request.tariff) {
    case "flat":
      tariff = flatTariff(steps, { ...DEFAULT_FLAT_TARIFF, ...options.flatTariff });
      break;
    case "time-of-use":
      tariff = timeOfUseTariff(steps, {
        ...DEFAULT_TIME_OF_USE_TARIFF,
        ...options.timeOfUseTariff,
      });
      break;
    case "dynamic":
      tariff = dynamicTariff(carbonGPerKWh, {
        ...DEFAULT_DYNAMIC_TARIFF,
        ...options.dynamicTariff,
      });
      break;
  }

  return {
    year: request.year,
    steps,
    temperatureC: weather.temperatureC,
    irradianceWm2: weather.irradianceWm2,
    carbonGPerKWh,
    importPencePerKWh: tariff.importPencePerKWh,
    exportPencePerKWh: tariff.exportPencePerKWh,
    standingChargePencePerDay: tariff.standingChargePencePerDay,
  };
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
