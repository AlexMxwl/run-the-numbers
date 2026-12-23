import { data } from "@rtn/data";
import { STEP_HOURS, STEPS_PER_DAY, stepsInYear } from "@rtn/domain";
import { clearSkyHorizontal, planeOfArray, sunPosition, type PlaneOrientation } from "./solar.ts";
import { ar1, deriveSeed, mulberry32, normal, persistenceFor } from "./random.ts";
import {
  scheduleExtremes,
  spellEnvelope,
  type ExtremeParams,
  type ExtremeSpell,
} from "./extremes.ts";

export interface WeatherParams {
  /** Site latitude, degrees north. */
  readonly latitudeDeg: number;
  /** Site longitude, degrees east (west negative). */
  readonly longitudeDeg: number;
  /** Orientation of the solar panels that irradiance is reported for. */
  readonly plane: PlaneOrientation;
  /** Annual mean outdoor temperature, °C. */
  readonly meanTemperatureC: number;
  /** Half the difference between the warmest and coldest seasonal temperature, °C. */
  readonly annualSwingC: number;
  /** Half the typical day-night temperature difference on a clear day, °C. */
  readonly dailySwingC: number;
  /** Standard deviation of weather noise around the seasonal pattern, °C. */
  readonly temperatureNoiseC: number;
  /** How long a warm or cold spell typically lasts, days. */
  readonly spellDays: number;
  /** How long a cloudy or sunny spell typically lasts, days. */
  readonly cloudSpellDays: number;
  /** Shifts every day towards clearer (positive) or cloudier (negative) skies. */
  readonly clearSkyBias: number;
  /**
   * Standard deviation of a slow temperature anomaly, °C, that makes whole
   * months milder or colder than usual. It is this times 1.5 in midwinter
   * and times 0.5 in midsummer, as winter months vary more in the UK.
   */
  readonly monthlyAnomalyC: number;
  /** How long a mild or cold month-scale anomaly typically lasts, days. */
  readonly monthlyAnomalyDays: number;
  /** Standard deviation of a slow shift towards sunnier or duller weeks, on the same scale as clearSkyBias. */
  readonly sunshineAnomaly: number;
  /** How long a sunnier or duller run of weeks typically lasts, days. */
  readonly sunshineAnomalyDays: number;
  /** Heat waves, cold snaps and dull spells. */
  readonly extremes: ExtremeParams;
}

export interface Weather {
  /** Outdoor air temperature, °C. */
  readonly temperatureC: Float32Array;
  /** Global horizontal irradiance, W/m². */
  readonly globalHorizontalWm2: Float32Array;
  /** Irradiance on the panel plane, W/m². */
  readonly irradianceWm2: Float32Array;
  /** The heat waves, cold snaps and dull spells in this year, by start day. */
  readonly extremes: readonly ExtremeSpell[];
}

/** Coldest day of the year (mid-January), as day of year. */
const COLDEST_DAY = 15;
/** Warmest hour of the day, hours UTC. */
const WARMEST_HOUR = 15;
/** Sunniest day of the year (the summer solstice), as day of year. */
const SUNNIEST_DAY = 172;
/**
 * Bounds on the half-hourly temperature: the UK's highest temperature on
 * record and the Midlands' lowest in recent decades. The generator stays
 * inside them almost always; these catch the rare seed that would not.
 */
const RECORD_HIGH_C = data.number("weather.records.highC");
const RECORD_LOW_C = data.number("weather.records.lowC");
/** How strongly a heat wave or cold snap clears the skies (anticyclonic weather), on the clearSkyBias scale. */
const HEAT_WAVE_CLEARING = 2;
const COLD_SNAP_CLEARING = 0.5;

/**
 * Generate a year of half-hourly temperature and solar irradiance.
 *
 * Temperature is a seasonal sine (coldest mid-January) plus a daily sine
 * (warmest mid-afternoon, larger on clear days) plus AR(1) noise lasting
 * several days. Irradiance is clear-sky irradiance scaled by a daily
 * cloudiness index (an AR(1) series, clearer in summer) with a little
 * half-hourly jitter, then transposed onto the panel plane.
 *
 * Two slower series make some months, and so some years, milder, colder,
 * sunnier or duller than others. On top of those sit occasional heat waves,
 * cold snaps and dull spells (see extremes.ts), which give the best and
 * worst years their realistic extremes.
 */
export function generateWeather(year: number, seed: number, params: WeatherParams): Weather {
  const steps = stepsInYear(year);
  const days = steps / STEPS_PER_DAY;

  const temperatureNoise = ar1(
    new Float32Array(steps),
    mulberry32(deriveSeed(seed, "temperature")),
    persistenceFor(params.spellDays * STEPS_PER_DAY),
    params.temperatureNoiseC,
  );
  const cloudIndex = ar1(
    new Float32Array(days),
    mulberry32(deriveSeed(seed, "cloud")),
    persistenceFor(params.cloudSpellDays),
    1,
  );
  const jitter = mulberry32(deriveSeed(seed, "cloud-jitter"));
  const monthlyAnomaly = ar1(
    new Float32Array(days),
    mulberry32(deriveSeed(seed, "monthly-anomaly")),
    persistenceFor(params.monthlyAnomalyDays),
    params.monthlyAnomalyC,
  );
  const sunshineAnomaly = ar1(
    new Float32Array(days),
    mulberry32(deriveSeed(seed, "sunshine-anomaly")),
    persistenceFor(params.sunshineAnomalyDays),
    params.sunshineAnomaly,
  );
  const extremes = scheduleExtremes(seed, days, params.extremes);

  const temperatureC = new Float32Array(steps);
  const globalHorizontalWm2 = new Float32Array(steps);
  const irradianceWm2 = new Float32Array(steps);

  for (let day = 0; day < days; day++) {
    const dayOfYear = day + 1;
    const seasonal = Math.cos((2 * Math.PI * (dayOfYear - SUNNIEST_DAY)) / 365);
    const winterness = Math.cos((2 * Math.PI * (dayOfYear - COLDEST_DAY)) / 365);

    // Spells act through their envelope at midday; temperature below
    // follows the envelope half-hour by half-hour.
    const active = extremes.filter(
      (spell) => spell.startDay <= day + 1 && spell.startDay + spell.days >= day,
    );
    let clearing = 0;
    let dimming = 0;
    for (const spell of active) {
      const strength = spellEnvelope(spell, day + 0.5);
      if (strength === 0) continue;
      if (spell.kind === "heat-wave") clearing = Math.max(clearing, HEAT_WAVE_CLEARING * strength);
      else if (spell.kind === "cold-snap")
        clearing = Math.max(clearing, COLD_SNAP_CLEARING * strength);
      else dimming = Math.max(dimming, spell.peak * strength);
    }

    // Logistic map from the AR(1) index to the share of clear-sky light that gets through.
    const clearness =
      (1 - dimming) *
      (0.1 +
        0.9 /
          (1 +
            Math.exp(
              -(
                1.3 * cloudIndex[day]! +
                params.clearSkyBias +
                0.5 * seasonal +
                sunshineAnomaly[day]! +
                clearing
              ),
            )));
    const seasonalTemperature =
      params.meanTemperatureC -
      params.annualSwingC * Math.cos((2 * Math.PI * (dayOfYear - COLDEST_DAY)) / 365) +
      (1 + 0.5 * winterness) * monthlyAnomaly[day]!;
    const dailySwing = params.dailySwingC * (0.4 + clearness);

    for (let slot = 0; slot < STEPS_PER_DAY; slot++) {
      const step = day * STEPS_PER_DAY + slot;
      const hourUtc = (slot + 0.5) * STEP_HOURS;

      // Overlapping spells of one kind merge into one, rather than adding up.
      let heatC = 0;
      let coldC = 0;
      for (const spell of active) {
        if (spell.kind === "heat-wave")
          heatC = Math.max(heatC, spell.peak * spellEnvelope(spell, day + hourUtc / 24));
        else if (spell.kind === "cold-snap")
          coldC = Math.min(coldC, spell.peak * spellEnvelope(spell, day + hourUtc / 24));
      }
      const spellC = heatC + coldC;

      const temperature =
        seasonalTemperature +
        spellC +
        dailySwing * Math.cos((2 * Math.PI * (hourUtc - WARMEST_HOUR)) / 24) +
        temperatureNoise[step]!;
      temperatureC[step] = Math.min(RECORD_HIGH_C, Math.max(RECORD_LOW_C, temperature));

      const sun = sunPosition(
        dayOfYear,
        hourUtc,
        params.latitudeDeg,
        params.longitudeDeg,
        params.plane,
      );
      if (sun.cosZenith > 0) {
        const share = Math.min(1, Math.max(0.05, clearness * (1 + 0.1 * normal(jitter))));
        const ghi = clearSkyHorizontal(sun.cosZenith) * share;
        globalHorizontalWm2[step] = ghi;
        irradianceWm2[step] = planeOfArray(ghi, sun, params.plane);
      }
    }
  }

  return { temperatureC, globalHorizontalWm2, irradianceWm2, extremes };
}
