import { STEP_HOURS, STEPS_PER_DAY, stepsInYear } from "@rtn/domain";
import { clearSkyHorizontal, planeOfArray, sunPosition, type PlaneOrientation } from "./solar.ts";
import { ar1, deriveSeed, mulberry32, normal, persistenceFor } from "./random.ts";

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
}

export interface Weather {
  /** Outdoor air temperature, °C. */
  readonly temperatureC: Float32Array;
  /** Global horizontal irradiance, W/m². */
  readonly globalHorizontalWm2: Float32Array;
  /** Irradiance on the panel plane, W/m². */
  readonly irradianceWm2: Float32Array;
}

/** Coldest day of the year (mid-January), as day of year. */
const COLDEST_DAY = 15;
/** Warmest hour of the day, hours UTC. */
const WARMEST_HOUR = 15;
/** Sunniest day of the year (the summer solstice), as day of year. */
const SUNNIEST_DAY = 172;

/**
 * Generate a year of half-hourly temperature and solar irradiance.
 *
 * Temperature is a seasonal sine (coldest mid-January) plus a daily sine
 * (warmest mid-afternoon, larger on clear days) plus AR(1) noise lasting
 * several days. Irradiance is clear-sky irradiance scaled by a daily
 * cloudiness index (an AR(1) series, clearer in summer) with a little
 * half-hourly jitter, then transposed onto the panel plane.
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

  const temperatureC = new Float32Array(steps);
  const globalHorizontalWm2 = new Float32Array(steps);
  const irradianceWm2 = new Float32Array(steps);

  for (let day = 0; day < days; day++) {
    const dayOfYear = day + 1;
    const seasonal = Math.cos((2 * Math.PI * (dayOfYear - SUNNIEST_DAY)) / 365);
    // Logistic map from the AR(1) index to the share of clear-sky light that gets through.
    const clearness =
      0.1 + 0.9 / (1 + Math.exp(-(1.3 * cloudIndex[day]! + params.clearSkyBias + 0.5 * seasonal)));
    const seasonalTemperature =
      params.meanTemperatureC -
      params.annualSwingC * Math.cos((2 * Math.PI * (dayOfYear - COLDEST_DAY)) / 365);
    const dailySwing = params.dailySwingC * (0.4 + clearness);

    for (let slot = 0; slot < STEPS_PER_DAY; slot++) {
      const step = day * STEPS_PER_DAY + slot;
      const hourUtc = (slot + 0.5) * STEP_HOURS;

      temperatureC[step] =
        seasonalTemperature +
        dailySwing * Math.cos((2 * Math.PI * (hourUtc - WARMEST_HOUR)) / 24) +
        temperatureNoise[step]!;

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

  return { temperatureC, globalHorizontalWm2, irradianceWm2 };
}
