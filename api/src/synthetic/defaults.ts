import type { CarbonParams } from "./carbon.ts";
import type { DynamicTariffParams, FlatTariffParams, TimeOfUseTariffParams } from "./tariffs.ts";
import type { WeatherParams } from "./weather.ts";

/*
 * Default parameters for the synthetic generators. Every figure here is an
 * illustrative placeholder chosen to look like a typical year in central
 * England, not a sourced value. They live in one file so they are easy to
 * see and change.
 */

export const DEFAULT_YEAR = 2025;
export const DEFAULT_SEED = 1;

export const DEFAULT_WEATHER: WeatherParams = {
  latitudeDeg: 52.5,
  longitudeDeg: -1.5,
  plane: { tiltDeg: 35, azimuthDeg: 0, albedo: 0.2 },
  meanTemperatureC: 10,
  annualSwingC: 6.5,
  dailySwingC: 4,
  temperatureNoiseC: 2,
  spellDays: 3,
  cloudSpellDays: 2,
  clearSkyBias: 0,
};

export const DEFAULT_CARBON: CarbonParams = {
  meanGPerKWh: 150,
  seasonalSwingGPerKWh: 40,
  eveningPeakGPerKWh: 40,
  solarReductionGPerKWh: 80,
  windReductionGPerKWh: 120,
  windSpellDays: 1.5,
  minGPerKWh: 30,
  maxGPerKWh: 350,
};

/*
 * Electricity standing charges, and the flat tariff's import price, follow
 * the Ofgem price cap for 1 January to 31 March 2027 (standard variable,
 * direct debit, GB average): 32.69 p/kWh and 54.77 p/day. Electricity
 * carries no VAT under the cap in that period. The gas baseline in
 * @rtn/domain uses the same cap period, so the two fuels are compared on
 * prices from the same quarter. The export, time-of-use and dynamic rates
 * remain illustrative placeholders.
 */
export const ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY = 54.77;

export const DEFAULT_FLAT_TARIFF: FlatTariffParams = {
  importPencePerKWh: 32.69,
  exportPencePerKWh: 15,
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};

export const DEFAULT_TIME_OF_USE_TARIFF: TimeOfUseTariffParams = {
  bands: [
    { start: "05:30", pencePerKWh: 30 },
    { start: "23:30", pencePerKWh: 7 },
  ],
  exportPencePerKWh: 15,
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};

export const DEFAULT_DYNAMIC_TARIFF: DynamicTariffParams = {
  meanImportPencePerKWh: 22,
  peakAdderPencePerKWh: 12,
  peakStartSlot: 32, // 16:00
  peakEndSlot: 38, // 19:00
  minImportPencePerKWh: -5,
  exportShareOfImport: 0.6,
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};
