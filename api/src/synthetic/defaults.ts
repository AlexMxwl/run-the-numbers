import { BUNDLED_DEFAULTS } from "#src/defaults.ts";
import type { CarbonParams } from "./carbon.ts";
import type {
  BandedExportTariffParams,
  DynamicTariffParams,
  FlatTariffParams,
  TimeOfUseTariffParams,
} from "./tariffs.ts";
import type { WeatherParams } from "./weather.ts";

/*
 * The synthetic generators' settings in the dataset that ships with the app
 * (see BUNDLED_DEFAULTS). The generators fall back on them for any setting a
 * caller leaves out.
 */

export const DEFAULT_YEAR: number = BUNDLED_DEFAULTS.year;
export const DEFAULT_SEED = 1;
export const DEFAULT_WEATHER: WeatherParams = BUNDLED_DEFAULTS.weather;
export const DEFAULT_CARBON: CarbonParams = BUNDLED_DEFAULTS.carbon;
export const DEFAULT_FLAT_TARIFF: FlatTariffParams = BUNDLED_DEFAULTS.flatTariff;
export const DEFAULT_ECONOMY_7_TARIFF: TimeOfUseTariffParams = BUNDLED_DEFAULTS.economy7Tariff;
export const DEFAULT_HEAT_PUMP_TARIFF: TimeOfUseTariffParams = BUNDLED_DEFAULTS.heatPumpTariff;
export const DEFAULT_EV_TARIFF: TimeOfUseTariffParams = BUNDLED_DEFAULTS.evTariff;
export const DEFAULT_SOLAR_TARIFF: BandedExportTariffParams = BUNDLED_DEFAULTS.solarTariff;
export const DEFAULT_DYNAMIC_TARIFF: DynamicTariffParams = BUNDLED_DEFAULTS.dynamicTariff;
