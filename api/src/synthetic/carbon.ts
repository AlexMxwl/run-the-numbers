import { STEP_HOURS, STEPS_PER_DAY } from "@rtn/domain";
import { ar1, deriveSeed, mulberry32, persistenceFor } from "./random.ts";

export interface CarbonParams {
  /** Annual mean carbon intensity, gCO2e/kWh. */
  readonly meanGPerKWh: number;
  /** How much higher than the mean in midwinter (and lower in midsummer), gCO2e/kWh. */
  readonly seasonalSwingGPerKWh: number;
  /** Extra intensity at the early-evening demand peak, gCO2e/kWh. */
  readonly eveningPeakGPerKWh: number;
  /** Reduction per kW/m² of global horizontal irradiance, as solar farms displace gas, gCO2e/kWh. */
  readonly solarReductionGPerKWh: number;
  /** Largest reduction on the windiest days, gCO2e/kWh. */
  readonly windReductionGPerKWh: number;
  /** How long a windy or calm spell typically lasts, days. */
  readonly windSpellDays: number;
  /** Lowest allowed intensity, gCO2e/kWh. */
  readonly minGPerKWh: number;
  /** Highest allowed intensity, gCO2e/kWh. */
  readonly maxGPerKWh: number;
}

/** Early-evening demand peak, hours UTC. */
const EVENING_PEAK_HOUR = 18;

/**
 * Generate a year of half-hourly grid carbon intensity.
 *
 * Built from a seasonal base (higher in winter), an early-evening peak, a
 * solar share that follows the synthetic irradiance (so sunny middays are
 * cleaner), and a wind share from its own AR(1) series lasting a day or two.
 * The result is shifted so its annual mean matches `meanGPerKWh`, then
 * clamped to the allowed range.
 */
export function generateCarbonIntensity(
  seed: number,
  globalHorizontalWm2: Float32Array,
  params: CarbonParams,
): Float32Array {
  const steps = globalHorizontalWm2.length;
  const wind = ar1(
    new Float32Array(steps),
    mulberry32(deriveSeed(seed, "wind")),
    persistenceFor(params.windSpellDays * STEPS_PER_DAY),
    1,
  );

  const carbon = new Float32Array(steps);
  let sum = 0;
  for (let step = 0; step < steps; step++) {
    const dayOfYear = Math.floor(step / STEPS_PER_DAY) + 1;
    const hourUtc = ((step % STEPS_PER_DAY) + 0.5) * STEP_HOURS;
    const seasonal = params.seasonalSwingGPerKWh * Math.cos((2 * Math.PI * (dayOfYear - 15)) / 365);
    const fromPeak = hourUtc - EVENING_PEAK_HOUR;
    const evening = params.eveningPeakGPerKWh * Math.exp(-(fromPeak * fromPeak) / (2 * 2 * 2));
    const solar = (params.solarReductionGPerKWh * globalHorizontalWm2[step]!) / 1000;
    const windShare = 1 / (1 + Math.exp(-1.5 * wind[step]!));
    const value = seasonal + evening - solar - params.windReductionGPerKWh * windShare;
    carbon[step] = value;
    sum += value;
  }

  const shift = params.meanGPerKWh - sum / steps;
  for (let step = 0; step < steps; step++) {
    carbon[step] = Math.min(params.maxGPerKWh, Math.max(params.minGPerKWh, carbon[step]! + shift));
  }
  return carbon;
}
