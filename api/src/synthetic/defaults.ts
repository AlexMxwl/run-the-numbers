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
 * prices from the same quarter.
 *
 * The time-of-use tariff follows the shape of Cosy Octopus, a tariff for
 * heat pumps: cheap 04:00 to 07:00, 13:00 to 16:00 and 22:00 to midnight,
 * dear 16:00 to 19:00, and a day rate the rest of the time. Its rates for
 * April to June 2026 (Birmingham: 13.93, 32.05 and 49.83 p/kWh, Sunsave)
 * were 0.57, 1.31 and 2.03 times that quarter's cap of 24.50 p/kWh; the same
 * multiples of the January 2027 cap give the rates below.
 *
 * The dynamic tariff averages the flat tariff's price over the year. Agile
 * Octopus has averaged well below the cap at times (17.66 p/kWh in London,
 * 1 to 23 November 2025) and well above it at others (38.59 p/kWh against a
 * 26.32 p/kWh cap, 1 to 23 November 2026; Selectra), so neither way is
 * assumed: it saves only by moving use away from the peak.
 *
 * Export rates remain illustrative placeholders.
 */
export const ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY = 54.77;

export const DEFAULT_FLAT_TARIFF: FlatTariffParams = {
  importPencePerKWh: 32.69,
  exportPencePerKWh: 15,
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};

export const DEFAULT_TIME_OF_USE_TARIFF: TimeOfUseTariffParams = {
  bands: [
    { start: "00:00", pencePerKWh: 42.8 },
    { start: "04:00", pencePerKWh: 18.6 },
    { start: "07:00", pencePerKWh: 42.8 },
    { start: "13:00", pencePerKWh: 18.6 },
    { start: "16:00", pencePerKWh: 66.5 },
    { start: "19:00", pencePerKWh: 42.8 },
    { start: "22:00", pencePerKWh: 18.6 },
  ],
  exportPencePerKWh: 15,
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};

export const DEFAULT_DYNAMIC_TARIFF: DynamicTariffParams = {
  meanImportPencePerKWh: 32.69,
  peakAdderPencePerKWh: 12,
  peakStartSlot: 32, // 16:00
  peakEndSlot: 38, // 19:00
  minImportPencePerKWh: -5,
  exportShareOfImport: 0.6,
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};
