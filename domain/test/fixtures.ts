import type { Conditions } from "../src/shared/conditions.ts";
import { STEP_HOURS, STEPS_PER_DAY, stepsInYear } from "../src/shared/time.ts";

export type FixtureTariff = "flat" | "time-of-use";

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

/** Sunshine on the panels: daylight from 06:00 to 18:00, strongest at noon, no clouds. */
const SUNRISE_HOUR = 6;
const DAYLIGHT_HOURS = 12;
/** Noon sunshine on a midsummer day, W/m². Midwinter noon gets a fifth of this, 140 W/m². */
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

/**
 * A simple, smooth year of conditions for domain tests, so they do not
 * depend on the synthetic generators in @rtn/api: sine-wave temperature and
 * carbon intensity, a midday bell of sunshine, and a flat or two-rate price.
 */
export function fixtureConditions(tariff: FixtureTariff = "time-of-use", year = 2025): Conditions {
  const steps = stepsInYear(year);
  const temperatureC = new Float32Array(steps);
  const irradianceWm2 = new Float32Array(steps);
  const carbonGPerKWh = new Float32Array(steps);
  const importPencePerKWh = new Float32Array(steps);
  const exportPencePerKWh = new Float32Array(steps).fill(EXPORT_PENCE);

  for (let step = 0; step < steps; step++) {
    const day = Math.floor(step / STEPS_PER_DAY);
    const slot = step % STEPS_PER_DAY;
    // The middle of the half-hour slot, in hours since midnight.
    const hour = (slot + 0.5) * STEP_HOURS;

    // How wintry the day is: +1 on 15 January, −1 in mid-July, following a cosine through the year.
    const winter = Math.cos((2 * Math.PI * (day - MIDWINTER_DAY)) / DAYS_PER_YEAR);

    const dailyCycle = Math.cos((2 * Math.PI * (hour - WARMEST_HOUR)) / 24);
    temperatureC[step] =
      MEAN_TEMPERATURE_C - SEASONAL_SWING_C * winter + DAILY_SWING_C * dailyCycle;

    // Half a sine wave across the daylight hours: 0 at sunrise and sunset, 1 at noon, negative at night.
    const daylight = Math.sin((Math.PI * (hour - SUNRISE_HOUR)) / DAYLIGHT_HOURS);
    // Scales noon sunshine from 0.2 of the midsummer peak in midwinter to 1.0 in midsummer.
    const seasonalStrength = 0.6 - 0.4 * winter;
    irradianceWm2[step] = daylight > 0 ? MIDSUMMER_NOON_WM2 * daylight * seasonalStrength : 0;

    carbonGPerKWh[step] = MEAN_CARBON_G_PER_KWH + SEASONAL_CARBON_SWING_G_PER_KWH * winter;

    if (tariff === "flat") {
      importPencePerKWh[step] = FLAT_IMPORT_PENCE;
    } else {
      const peak = slot >= PEAK_START_SLOT && slot < PEAK_END_SLOT;
      importPencePerKWh[step] = peak ? PEAK_IMPORT_PENCE : OFF_PEAK_IMPORT_PENCE;
    }
  }

  return {
    year,
    steps,
    temperatureC,
    irradianceWm2,
    carbonGPerKWh,
    importPencePerKWh,
    exportPencePerKWh,
    standingChargePencePerDay: STANDING_CHARGE_PENCE_PER_DAY,
  };
}

/** Every device switched on, for `defaultHousehold`. */
export const ALL_DEVICES = { solar: true, battery: true, heatPump: true, ev: true } as const;
