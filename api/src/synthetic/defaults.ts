import type { CarbonParams } from "./carbon.ts";
import type {
  BandedExportTariffParams,
  DynamicTariffParams,
  FlatTariffParams,
  TimeOfUseTariffParams,
} from "./tariffs.ts";
import type { WeatherParams } from "./weather.ts";

/*
 * Default parameters for the synthetic generators. Every figure here is an
 * illustrative placeholder chosen to look like a typical year in central
 * England, not a sourced value. They live in one file so they are easy to
 * see and change.
 */

export const DEFAULT_YEAR = 2025;
export const DEFAULT_SEED = 1;

/*
 * Year-to-year variation and extremes are sized so that several hundred
 * seeds look like the Midlands in the recent climate (1991 to 2020 and the
 * years since), checked against Met Office records:
 *
 * - Annual mean temperature varies by about ±0.5 °C (standard deviation),
 *   and heating degree days by about ±7%, so the coldest years need about a
 *   fifth more heating than the mildest, as 2010 did against 2022.
 * - Heat waves (three or more days at or above 27 °C, the Met Office
 *   threshold for much of the Midlands) come in about two years in five.
 *   The hottest are short and peak in the mid to high 30s °C, at most the UK record
 *   of 40.3 °C (Coningsby, 19 July 2022); the longest, like 1976's 16 days
 *   above 30 °C at Cardington, are less intense.
 * - Cold snaps bring days that barely rise above freezing and nights of
 *   −8 to −15 °C, as in February and March 2018. About one year in ten falls
 *   below −10 °C. The longest run for about five weeks, like late November
 *   to the end of December 2010 (the coldest UK December on record, −1 °C,
 *   with −19.6 °C at Shawbury); the coldest synthetic months reach −1 to
 *   −2 °C, against −2.1 °C for January 1963 in the Central England series.
 * - Dull spells, such as anticyclonic gloom, take a fifth to a half of the
 *   day's sunshine for one to three weeks. With slow sunnier and duller runs
 *   of weeks, annual irradiance varies by about ±5%, between roughly the
 *   UK's dullest recent years and 2025, its sunniest on record (1,648 hours,
 *   118% of average).
 *
 * The rates, lengths and intensities are tuned by hand to those figures,
 * not fitted to data. Real weather years will replace them.
 */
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
  monthlyAnomalyC: 1.1,
  monthlyAnomalyDays: 25,
  sunshineAnomaly: 0.2,
  sunshineAnomalyDays: 20,
  extremes: {
    heatWaves: {
      perYear: 1.2,
      season: [160, 235],
      minDays: 3,
      extraDays: 3,
      maxDays: 16,
      minPeak: 5,
      maxPeak: 12,
      fullStrengthDays: 6,
    },
    coldSnaps: {
      perYear: 0.8,
      season: [335, 60],
      minDays: 4,
      extraDays: 6,
      maxDays: 35,
      minPeak: -4,
      maxPeak: -11,
      fullStrengthDays: 10,
    },
    dullSpells: {
      perYear: 1,
      season: [1, 365],
      minDays: 5,
      extraDays: 5,
      maxDays: 21,
      minPeak: 0.2,
      maxPeak: 0.5,
      fullStrengthDays: 21,
    },
  },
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
 * The Economy 7 tariff has a cheap night rate for seven hours, here 00:00 to
 * 07:00, the most common window (each meter's own window is set by its
 * region and supplier), and a day rate the rest of the time. Flexible
 * Octopus Economy 7 in London (13.99 and 33.11 p/kWh, checked 17 November
 * 2026; Energy Made Easy) was 0.532 and 1.258 times the London cap of 26.32
 * p/kWh; the same multiples of the January 2027 cap give the rates below.
 *
 * The heat pump tariff follows the shape of Cosy Octopus, a tariff for
 * heat pumps: cheap 04:00 to 07:00, 13:00 to 16:00 and 22:00 to midnight,
 * dear 16:00 to 19:00, and a day rate the rest of the time. Its rates for
 * April to June 2026 (Birmingham: 13.93, 32.05 and 49.83 p/kWh, Sunsave)
 * were 0.57, 1.31 and 2.03 times that quarter's cap of 24.50 p/kWh; the same
 * multiples of the January 2027 cap give the rates below.
 *
 * The EV tariff follows the shape of Intelligent Octopus Go, a tariff for
 * homes with an EV: cheap for the whole home 23:30 to 05:30, and a day rate
 * the rest of the time. Its rates from 5 November 2026 (London: 9.90 and
 * 34.16 p/kWh) were 0.376 and 1.298 times the London cap of 26.32 p/kWh; the
 * same multiples of the January 2027 cap give the rates below. Octopus can
 * add extra cheap slots when it schedules the car's charging; those are left
 * out.
 *
 * The solar tariff follows Octopus Flux, a tariff for homes with solar
 * panels: import and export are both cheap 02:00 to 05:00, dear 16:00 to
 * 19:00, and at a day rate the rest of the time. Its London rates from 19
 * October 2026 (import 16.17, 26.78 and 37.38 p/kWh; export 4.72, 11.11 and
 * 30.31 p/kWh; Battery Storage Quotes, from Octopus's published rates) were
 * 0.614, 1.017 and 1.420 times the London cap of 26.32 p/kWh for import, and
 * 0.179, 0.422 and 1.152 times it for export. Octopus moves Flux's export
 * rates with its import rates, so the same multiples of the January 2027 cap
 * give both sets of rates below.
 *
 * The dynamic tariff averages the flat tariff's price over the year. Agile
 * Octopus has averaged well below the cap at times (17.66 p/kWh in London,
 * 1 to 23 November 2025) and well above it at others (38.59 p/kWh against a
 * 26.32 p/kWh cap, 1 to 23 November 2026; Selectra), so neither way is
 * assumed: it saves only by moving use away from the peak.
 *
 * Export rates other than the solar tariff's remain illustrative placeholders.
 */
export const ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY = 54.77;

export const DEFAULT_FLAT_TARIFF: FlatTariffParams = {
  importPencePerKWh: 32.69,
  exportPencePerKWh: 15,
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};

export const DEFAULT_ECONOMY_7_TARIFF: TimeOfUseTariffParams = {
  bands: [
    { start: "00:00", pencePerKWh: 17.4 },
    { start: "07:00", pencePerKWh: 41.1 },
  ],
  exportPencePerKWh: 15,
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};

export const DEFAULT_HEAT_PUMP_TARIFF: TimeOfUseTariffParams = {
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

export const DEFAULT_EV_TARIFF: TimeOfUseTariffParams = {
  bands: [
    { start: "00:00", pencePerKWh: 12.3 },
    { start: "05:30", pencePerKWh: 42.4 },
    { start: "23:30", pencePerKWh: 12.3 },
  ],
  exportPencePerKWh: 15,
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};

export const DEFAULT_SOLAR_TARIFF: BandedExportTariffParams = {
  bands: [
    { start: "00:00", pencePerKWh: 33.3 },
    { start: "02:00", pencePerKWh: 20.1 },
    { start: "05:00", pencePerKWh: 33.3 },
    { start: "16:00", pencePerKWh: 46.4 },
    { start: "19:00", pencePerKWh: 33.3 },
  ],
  exportBands: [
    { start: "00:00", pencePerKWh: 13.8 },
    { start: "02:00", pencePerKWh: 5.9 },
    { start: "05:00", pencePerKWh: 13.8 },
    { start: "16:00", pencePerKWh: 37.6 },
    { start: "19:00", pencePerKWh: 13.8 },
  ],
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
