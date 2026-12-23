import { type Band, data } from "@rtn/data";
import type { CarbonParams } from "./carbon.ts";
import type { ExtremeSpellParams } from "./extremes.ts";
import type {
  BandedExportTariffParams,
  DynamicTariffParams,
  FlatTariffParams,
  TimeOfUseBand,
  TimeOfUseTariffParams,
} from "./tariffs.ts";
import type { WeatherParams } from "./weather.ts";

/*
 * Default parameters for the synthetic generators, read from the dataset in
 * @rtn/data, where each value's source or reasoning is recorded
 * (data/values/weather.json and data/values/tariffs.json).
 */

export const DEFAULT_YEAR = data.number("site.year");
export const DEFAULT_SEED = 1;

const extremeSpells = (key: string): ExtremeSpellParams => ({
  perYear: data.number(`${key}.perYear`),
  season: data.pair(`${key}.season`),
  minDays: data.number(`${key}.minDays`),
  extraDays: data.number(`${key}.extraDays`),
  maxDays: data.number(`${key}.maxDays`),
  minPeak: data.number(`${key}.minPeak`),
  maxPeak: data.number(`${key}.maxPeak`),
  fullStrengthDays: data.number(`${key}.fullStrengthDays`),
});

export const DEFAULT_WEATHER: WeatherParams = {
  latitudeDeg: data.number("site.latitudeDeg"),
  longitudeDeg: data.number("site.longitudeDeg"),
  plane: {
    tiltDeg: data.number("site.tiltDeg"),
    azimuthDeg: data.number("site.azimuthDeg"),
    albedo: data.number("site.albedo"),
  },
  meanTemperatureC: data.number("weather.meanTemperatureC"),
  annualSwingC: data.number("weather.annualSwingC"),
  dailySwingC: data.number("weather.dailySwingC"),
  temperatureNoiseC: data.number("weather.temperatureNoiseC"),
  spellDays: data.number("weather.spellDays"),
  cloudSpellDays: data.number("weather.cloudSpellDays"),
  clearSkyBias: data.number("weather.clearSkyBias"),
  monthlyAnomalyC: data.number("weather.monthlyAnomalyC"),
  monthlyAnomalyDays: data.number("weather.monthlyAnomalyDays"),
  sunshineAnomaly: data.number("weather.sunshineAnomaly"),
  sunshineAnomalyDays: data.number("weather.sunshineAnomalyDays"),
  extremes: {
    heatWaves: extremeSpells("weather.extremes.heatWaves"),
    coldSnaps: extremeSpells("weather.extremes.coldSnaps"),
    dullSpells: extremeSpells("weather.extremes.dullSpells"),
  },
};

export const DEFAULT_CARBON: CarbonParams = {
  meanGPerKWh: data.number("carbon.meanGPerKWh"),
  seasonalSwingGPerKWh: data.number("carbon.seasonalSwingGPerKWh"),
  eveningPeakGPerKWh: data.number("carbon.eveningPeakGPerKWh"),
  solarReductionGPerKWh: data.number("carbon.solarReductionGPerKWh"),
  windReductionGPerKWh: data.number("carbon.windReductionGPerKWh"),
  windSpellDays: data.number("carbon.windSpellDays"),
  minGPerKWh: data.number("carbon.minGPerKWh"),
  maxGPerKWh: data.number("carbon.maxGPerKWh"),
};

/** The electricity price cap's unit rate, pence/kWh: the Flat tariff's price and the Dynamic tariff's mean. */
export const PRICE_CAP_PENCE_PER_KWH = data.number("tariffs.priceCap.importPencePerKWh");

/** The price cap's standing charge, pence/day, on every tariff. */
export const ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY = data.number(
  "tariffs.priceCap.standingChargePencePerDay",
);

/** The export price of every tariff that pays one price for export, pence/kWh. */
const EXPORT_PENCE_PER_KWH = data.number("tariffs.export.pencePerKWh");

/**
 * A tariff's rates as observed, each scaled by the ratio of today's price
 * cap to the cap they were observed under, to the nearest 0.1p. A tariff
 * observed in another region or quarter is so compared on today's prices.
 */
export function scaleToCap(
  observed: readonly Band[],
  observedCapPencePerKWh: number,
  capPencePerKWh: number = PRICE_CAP_PENCE_PER_KWH,
): TimeOfUseBand[] {
  return observed.map(({ start, pencePerKWh }) => ({
    start,
    pencePerKWh: Math.round((pencePerKWh / observedCapPencePerKWh) * capPencePerKWh * 10) / 10,
  }));
}

const scaledBands = (key: string, bands = "observedBands") =>
  scaleToCap(data.bands(`${key}.${bands}`), data.number(`${key}.observedCapPencePerKWh`));

export const DEFAULT_FLAT_TARIFF: FlatTariffParams = {
  importPencePerKWh: PRICE_CAP_PENCE_PER_KWH,
  exportPencePerKWh: EXPORT_PENCE_PER_KWH,
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};

export const DEFAULT_ECONOMY_7_TARIFF: TimeOfUseTariffParams = {
  bands: scaledBands("tariffs.economySeven"),
  exportPencePerKWh: EXPORT_PENCE_PER_KWH,
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};

export const DEFAULT_HEAT_PUMP_TARIFF: TimeOfUseTariffParams = {
  bands: scaledBands("tariffs.heatPump"),
  exportPencePerKWh: EXPORT_PENCE_PER_KWH,
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};

export const DEFAULT_EV_TARIFF: TimeOfUseTariffParams = {
  bands: scaledBands("tariffs.ev"),
  exportPencePerKWh: EXPORT_PENCE_PER_KWH,
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};

export const DEFAULT_SOLAR_TARIFF: BandedExportTariffParams = {
  bands: scaledBands("tariffs.solar", "observedImportBands"),
  exportBands: scaledBands("tariffs.solar", "observedExportBands"),
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};

export const DEFAULT_DYNAMIC_TARIFF: DynamicTariffParams = {
  meanImportPencePerKWh: PRICE_CAP_PENCE_PER_KWH,
  peakAdderPencePerKWh: data.number("tariffs.dynamic.peakAdderPencePerKWh"),
  peakStartSlot: data.number("tariffs.dynamic.peakStartSlot"),
  peakEndSlot: data.number("tariffs.dynamic.peakEndSlot"),
  minImportPencePerKWh: data.number("tariffs.dynamic.minImportPencePerKWh"),
  exportShareOfImport: data.number("tariffs.dynamic.exportShareOfImport"),
  standingChargePencePerDay: ELECTRICITY_STANDING_CHARGE_PENCE_PER_DAY,
};
