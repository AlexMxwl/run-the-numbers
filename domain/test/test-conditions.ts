/**
 * Made-up conditions for the domain tests: a year of weather, grid carbon
 * intensity and prices, one value per half-hour step.
 *
 * Why not use the synthetic generators in @rtn/api? The domain package must
 * not depend on api, and the domain tests should not move when the
 * generators are retuned or replaced with real data. (A separate test in
 * api/test/integration runs the engine on the real generators.)
 *
 * Developers often call shared test data like this "test fixtures".
 *
 * There are two years, for two kinds of test:
 *
 * - `smoothYear` is SMOOTH: gentle sine-wave seasons and days, a
 *   cloudless sky and a fixed tariff. Every number is predictable, which is
 *   what the golden totals and accounting tests need. It is too gentle to
 *   stress the engine, so it is not enough on its own for the rule checks.
 *
 * - `roughYear` is ROUGH: the same seasons with deliberate trouble
 *   added (a hard cold snap, random cloud, a dull week in summer, a jumpy
 *   dynamic tariff that sometimes goes negative, and a daily carbon cycle).
 *   It is for tests that check rules which must hold whatever the weather,
 *   such as energy balance and device limits. It is seeded, so it is the
 *   same on every run.
 */
import type { Conditions } from "../src/shared/conditions.ts";
import { STEP_HOURS, STEPS_PER_DAY, stepsInYear } from "../src/shared/time.ts";

export type SmoothYearTariff = "flat" | "time-of-use";

// --- Seasons, shared by both years --------------------------------------

/** Day of the year (0 = 1 January) that is coldest, darkest and dirtiest: 15 January. */
const MIDWINTER_DAY = 14;
const DAYS_PER_YEAR = 365;

/** Outdoor temperature: a yearly mean, a seasonal swing either side of it, and a daily swing. */
const MEAN_TEMPERATURE_C = 10;
/** Daily means run from 10 − 6.5 = 3.5 °C in midwinter to 10 + 6.5 = 16.5 °C in midsummer. */
const SEASONAL_SWING_C = 6.5;
/** Each day is up to 3 °C warmer or cooler than its mean, warmest at 15:00. */
const DAILY_SWING_C = 3;
const WARMEST_HOUR = 15;

/** Sunshine on the panels: daylight from 06:00 to 18:00, strongest at noon. */
const SUNRISE_HOUR = 6;
const DAYLIGHT_HOURS = 12;
/** Noon sunshine on a cloudless midsummer day, W/m². Midwinter noon gets a fifth of this, 140 W/m². */
const MIDSUMMER_NOON_WM2 = 700;

/** Grid carbon intensity: 190 g/kWh in midwinter, when gas plants run more, down to 110 in midsummer. */
const MEAN_CARBON_G_PER_KWH = 150;
const SEASONAL_CARBON_SWING_G_PER_KWH = 40;

/** Prices, pence per kWh. */
const FLAT_IMPORT_PENCE = 25;
const PEAK_IMPORT_PENCE = 30;
const OFF_PEAK_IMPORT_PENCE = 7;
/** Peak rate runs from slot 11 (05:30) up to slot 47 (23:30); the rest of the night is off-peak. */
const PEAK_START_SLOT = 11;
const PEAK_END_SLOT = 47;
const EXPORT_PENCE = 15;
const STANDING_CHARGE_PENCE_PER_DAY = 55;

/** Where a step sits in the day and the year, and the smooth seasonal values for it. */
interface Moment {
  readonly day: number;
  readonly slot: number;
  /** The middle of the half-hour slot, in hours since midnight. */
  readonly hour: number;
  /** How wintry the day is: +1 on 15 January, −1 in mid-July, following a cosine through the year. */
  readonly winter: number;
  /** Outdoor temperature on a typical day, °C. */
  readonly temperatureC: number;
  /** Sunshine with no cloud, W/m². */
  readonly clearSkyWm2: number;
  /** Grid carbon intensity before any daily pattern, g/kWh. */
  readonly carbonGPerKWh: number;
}

function momentOf(step: number): Moment {
  const day = Math.floor(step / STEPS_PER_DAY);
  const slot = step % STEPS_PER_DAY;
  const hour = (slot + 0.5) * STEP_HOURS;
  const winter = Math.cos((2 * Math.PI * (day - MIDWINTER_DAY)) / DAYS_PER_YEAR);

  const dailyCycle = Math.cos((2 * Math.PI * (hour - WARMEST_HOUR)) / 24);
  const temperatureC = MEAN_TEMPERATURE_C - SEASONAL_SWING_C * winter + DAILY_SWING_C * dailyCycle;

  // Half a sine wave across the daylight hours: 0 at sunrise and sunset, 1 at noon, negative at night.
  const daylight = Math.sin((Math.PI * (hour - SUNRISE_HOUR)) / DAYLIGHT_HOURS);
  // Scales noon sunshine from 0.2 of the midsummer peak in midwinter to 1.0 in midsummer.
  const seasonalStrength = 0.6 - 0.4 * winter;
  const clearSkyWm2 = daylight > 0 ? MIDSUMMER_NOON_WM2 * daylight * seasonalStrength : 0;

  const carbonGPerKWh = MEAN_CARBON_G_PER_KWH + SEASONAL_CARBON_SWING_G_PER_KWH * winter;

  return { day, slot, hour, winter, temperatureC, clearSkyWm2, carbonGPerKWh };
}

/** Empty columns for a year of conditions, with the fixed export price and standing charge. */
function emptyConditions(year: number): Conditions {
  const steps = stepsInYear(year);
  return {
    year,
    steps,
    temperatureC: new Float32Array(steps),
    irradianceWm2: new Float32Array(steps),
    carbonGPerKWh: new Float32Array(steps),
    importPencePerKWh: new Float32Array(steps),
    exportPencePerKWh: new Float32Array(steps).fill(EXPORT_PENCE),
    standingChargePencePerDay: STANDING_CHARGE_PENCE_PER_DAY,
  };
}

// --- Smooth year --------------------------------------------------------

/**
 * A smooth, predictable year: the seasonal curves above with no cloud, and
 * either a flat price or a two-rate time-of-use price.
 */
export function smoothYear(tariff: SmoothYearTariff = "time-of-use", year = 2025): Conditions {
  const conditions = emptyConditions(year);
  for (let step = 0; step < conditions.steps; step++) {
    const moment = momentOf(step);
    conditions.temperatureC[step] = moment.temperatureC;
    conditions.irradianceWm2[step] = moment.clearSkyWm2;
    conditions.carbonGPerKWh[step] = moment.carbonGPerKWh;

    if (tariff === "flat") {
      conditions.importPencePerKWh[step] = FLAT_IMPORT_PENCE;
    } else {
      const peak = moment.slot >= PEAK_START_SLOT && moment.slot < PEAK_END_SLOT;
      conditions.importPencePerKWh[step] = peak ? PEAK_IMPORT_PENCE : OFF_PEAK_IMPORT_PENCE;
    }
  }
  return conditions;
}

// --- Rough year ---------------------------------------------------------

/**
 * A hard cold snap from 2 to 8 February: daily means around −10 °C, nights
 * near −13 °C. This keeps the heat pump close to its full output, with hot
 * water and space heating competing for it.
 */
const COLD_SNAP_FIRST_DAY = 32;
const COLD_SNAP_LAST_DAY = 38;
const COLD_SNAP_MEAN_C = -10;

/** A dull week in June (days 160 to 166) with almost no sun, so summer batteries run flat. */
const DULL_WEEK_FIRST_DAY = 160;
const DULL_WEEK_LAST_DAY = 166;
const DULL_WEEK_SUN_SHARE = 0.05;

/** On other days, the share of clear-sky sunshine that gets through the cloud, 0.1 to 1. */
const MIN_SUN_SHARE = 0.1;

/**
 * A daily carbon pattern: up to 60 g/kWh dirtier at the 18:00 evening peak,
 * and up to 80 g/kWh cleaner when the sun is strongest, as solar farms run.
 */
const EVENING_CARBON_PEAK_G_PER_KWH = 60;
const EVENING_PEAK_HOUR = 18;
const SOLAR_CARBON_DIP_G_PER_KWH = 80;

/**
 * A jumpy dynamic tariff, pence per kWh: a base price, a 16:00 to 19:00 peak,
 * random half-hour noise, and on sunny summer middays a chance of a negative
 * price, when the grid pays you to use power.
 */
const DYNAMIC_BASE_PENCE = 18;
const DYNAMIC_PEAK_EXTRA_PENCE = 17;
const DYNAMIC_PEAK_START_SLOT = 32;
const DYNAMIC_PEAK_END_SLOT = 38;
const DYNAMIC_NOISE_PENCE = 8;
const NEGATIVE_PRICE_PENCE = -5;
/** Chance of a negative price in a half-hour with over 500 W/m² of sunshine. */
const NEGATIVE_PRICE_CHANCE = 0.3;
const NEGATIVE_PRICE_MIN_SUN_WM2 = 500;

/**
 * A small seeded random number generator (mulberry32), so the rough year is
 * the same on every run. It returns numbers from 0 up to 1. This is a copy of
 * the one in @rtn/api, kept here so the domain tests stay independent.
 */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A rough, stressful year for rule checks: the smooth seasons plus a cold
 * snap, random daily cloud, a dull summer week, a dynamic tariff with
 * negative prices, and a daily carbon cycle. Defaults to a leap year, so the
 * rule checks also cover 17,568 steps.
 */
export function roughYear(year = 2028, seed = 1): Conditions {
  const conditions = emptyConditions(year);
  const random = seededRandom(seed);
  let sunShare = 1;

  for (let step = 0; step < conditions.steps; step++) {
    const moment = momentOf(step);
    const { day, slot, hour } = moment;

    const inColdSnap = day >= COLD_SNAP_FIRST_DAY && day <= COLD_SNAP_LAST_DAY;
    // In the cold snap, swap the seasonal mean for the cold snap mean, keeping the daily swing.
    const seasonalMeanC = MEAN_TEMPERATURE_C - SEASONAL_SWING_C * moment.winter;
    conditions.temperatureC[step] = inColdSnap
      ? moment.temperatureC - seasonalMeanC + COLD_SNAP_MEAN_C
      : moment.temperatureC;

    // Pick a new cloud level at the start of each day.
    if (slot === 0) {
      const inDullWeek = day >= DULL_WEEK_FIRST_DAY && day <= DULL_WEEK_LAST_DAY;
      sunShare = inDullWeek ? DULL_WEEK_SUN_SHARE : MIN_SUN_SHARE + (1 - MIN_SUN_SHARE) * random();
    }
    const sunshineWm2 = moment.clearSkyWm2 * sunShare;
    conditions.irradianceWm2[step] = sunshineWm2;

    // Bell curve around the evening peak, about two hours wide.
    const eveningPeak = Math.exp(-(((hour - EVENING_PEAK_HOUR) / 2) ** 2));
    const solarDip = SOLAR_CARBON_DIP_G_PER_KWH * (sunshineWm2 / MIDSUMMER_NOON_WM2);
    conditions.carbonGPerKWh[step] = Math.max(
      20,
      moment.carbonGPerKWh + EVENING_CARBON_PEAK_G_PER_KWH * eveningPeak - solarDip,
    );

    const peak = slot >= DYNAMIC_PEAK_START_SLOT && slot < DYNAMIC_PEAK_END_SLOT;
    // Noise is spread evenly from −8p to +8p.
    const noise = DYNAMIC_NOISE_PENCE * (2 * random() - 1);
    const negative = sunshineWm2 > NEGATIVE_PRICE_MIN_SUN_WM2 && random() < NEGATIVE_PRICE_CHANCE;
    conditions.importPencePerKWh[step] = negative
      ? NEGATIVE_PRICE_PENCE
      : DYNAMIC_BASE_PENCE + (peak ? DYNAMIC_PEAK_EXTRA_PENCE : 0) + noise;
  }
  return conditions;
}

/** Every device switched on, for `defaultHousehold`. */
export const ALL_DEVICES = { solar: true, battery: true, heatPump: true, ev: true } as const;
