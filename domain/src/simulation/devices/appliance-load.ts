import { data } from "@rtn/data";
import { STEP_HOURS, STEPS_PER_DAY, isWeekend } from "#src/shared/time.ts";

export interface ApplianceLoadParams {
  /** Electricity used by lights, appliances, cooking and electronics per year, kWh. */
  readonly annualKWh: number;
  /** How much more is used in midwinter than on average (and less in midsummer), 0 to 1. */
  readonly seasonalSwing: number;
}

/**
 * Relative power in each hour of a weekday and of a weekend day, from 00:00:
 * low overnight, a morning peak and a larger evening peak. Weekends start
 * later and use more during the day.
 */
const WEEKDAY_HOURLY = data.numbers("applianceLoad.weekdayHourly");
const WEEKEND_HOURLY = data.numbers("applianceLoad.weekendHourly");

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
