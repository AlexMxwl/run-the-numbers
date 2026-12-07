import { STEP_HOURS, STEPS_PER_DAY, isWeekend } from "#src/shared/time.ts";

export interface ApplianceLoadParams {
  /** Electricity used by lights, appliances, cooking and electronics per year, kWh. */
  readonly annualKWh: number;
  /** How much more is used in midwinter than on average (and less in midsummer), 0 to 1. */
  readonly seasonalSwing: number;
}

/** Relative power in each hour of a weekday: low overnight, a morning peak and a larger evening peak. */
const WEEKDAY_HOURLY = [
  0.5, 0.45, 0.42, 0.4, 0.4, 0.45, 0.7, 1.2, 1.1, 0.8, 0.7, 0.7, 0.8, 0.75, 0.7, 0.75, 0.95, 1.4,
  1.7, 1.6, 1.4, 1.2, 0.9, 0.65,
];
/** Weekends start later and use more during the day. */
const WEEKEND_HOURLY = [
  0.55, 0.45, 0.42, 0.4, 0.4, 0.42, 0.5, 0.7, 1.0, 1.2, 1.2, 1.2, 1.3, 1.2, 1.1, 1.0, 1.1, 1.4, 1.6,
  1.5, 1.35, 1.2, 1.0, 0.7,
];

/**
 * Everything electrical that is not heating, hot water or the car: a fixed
 * daily profile, with a weekend variant, scaled by season (more lighting in
 * winter) so the year adds up to `annualKWh`.
 */
export class ApplianceLoad {
  /** Energy used in every step of the year, kWh. */
  readonly perStepKWh: Float32Array;

  constructor(params: ApplianceLoadParams, year: number, steps: number) {
    const days = steps / STEPS_PER_DAY;
    const perStep = new Float32Array(steps);
    let total = 0;
    for (let day = 0; day < days; day++) {
      const hourly = isWeekend(year, day) ? WEEKEND_HOURLY : WEEKDAY_HOURLY;
      const season = 1 + params.seasonalSwing * Math.cos((2 * Math.PI * (day + 1 - 15)) / 365);
      for (let slot = 0; slot < STEPS_PER_DAY; slot++) {
        const value = hourly[slot >> 1]! * season * STEP_HOURS;
        perStep[day * STEPS_PER_DAY + slot] = value;
        total += value;
      }
    }
    const scale = (params.annualKWh * (days / 365)) / total;
    for (let step = 0; step < steps; step++) perStep[step] = perStep[step]! * scale;
    this.perStepKWh = perStep;
  }
}
