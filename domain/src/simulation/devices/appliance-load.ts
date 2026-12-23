import { STEP_HOURS, STEPS_PER_DAY, isWeekend } from "#src/shared/time.ts";

export interface ApplianceLoadParams {
  /** Electricity used by lights, appliances, cooking and electronics per year, kWh. */
  readonly annualKWh: number;
  /** How much more is used in midwinter than on average (and less in midsummer), 0 to 1. */
  readonly seasonalSwing: number;
  /**
   * Relative power in each hour of a weekday, 24 values from 00:00: low
   * overnight, a morning peak and a larger evening peak. Only the shape
   * matters, as the year is scaled to annualKWh.
   */
  readonly weekdayHourly: readonly number[];
  /** The same for a weekend day, which starts later and uses more during the day. */
  readonly weekendHourly: readonly number[];
}

const HOURS_PER_DAY = 24;

/**
 * Everything electrical that is not heating, hot water or the car: a fixed
 * daily profile, with a weekend variant, scaled by season (more lighting in
 * winter) so the year adds up to `annualKWh`.
 */
export class ApplianceLoad {
  /** Energy used in every step of the year, kWh. */
  readonly perStepKWh: Float32Array;

  constructor(params: ApplianceLoadParams, year: number, steps: number) {
    for (const profile of [params.weekdayHourly, params.weekendHourly]) {
      if (profile.length !== HOURS_PER_DAY)
        throw new RangeError(
          `An hourly profile needs ${HOURS_PER_DAY} values, got ${profile.length}`,
        );
    }
    const days = steps / STEPS_PER_DAY;
    const perStep = new Float32Array(steps);
    let total = 0;
    for (let day = 0; day < days; day++) {
      const hourly = isWeekend(year, day) ? params.weekendHourly : params.weekdayHourly;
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
