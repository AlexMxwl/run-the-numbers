import { STEPS_PER_DAY, isWeekend } from "#src/shared/time.ts";
import { type CookingParams, cookerFor } from "./cooking.ts";

export interface ApplianceLoadParams {
  /**
   * Electricity used by lights, appliances, cooking and electronics per year
   * today, kWh. It includes what today's cooker uses, as a bill would.
   */
  readonly annualKWh: number;
  /** How much more is used in midwinter than on average (and less in midsummer), 0 to 1. */
  readonly seasonalSwing: number;
  /**
   * Relative power in each half-hour of a weekday, 48 values from 00:00: low
   * overnight, a morning rise and a larger evening peak. Only the shape
   * matters, as the year is scaled to annualKWh.
   */
  readonly weekdayHalfHourly: readonly number[];
  /** The same for a weekend day, which starts later and uses more during the day. */
  readonly weekendHalfHourly: readonly number[];
  readonly cooking: CookingParams;
}

const HOURS_PER_DAY = 24;
const DAYS_PER_YEAR = 365;

/** A profile as 48 half-hours that add up to 1 over the average day of the year. */
function perAverageDay(
  weekday: readonly number[],
  weekend: readonly number[],
  year: number,
  days: number,
): { weekday: number[]; weekend: number[] } {
  let weekends = 0;
  for (let day = 0; day < days; day++) if (isWeekend(year, day)) weekends++;
  const sum = (profile: readonly number[]) => profile.reduce((total, value) => total + value, 0);
  const average = (sum(weekday) * (days - weekends) + sum(weekend) * weekends) / days;
  const scaled = (profile: readonly number[]) => profile.map((value) => value / average);
  return { weekday: scaled(weekday), weekend: scaled(weekend) };
}

function checkLength(profiles: readonly (readonly number[])[], length: number, name: string) {
  for (const profile of profiles)
    if (profile.length !== length)
      throw new RangeError(`${name} profile needs ${length} values, got ${profile.length}`);
}

/**
 * Everything electrical that is not heating, hot water or the car: a fixed
 * daily profile, with a weekend variant, scaled by season (more lighting in
 * winter), with cooking on top at its own times of day.
 *
 * On today's cooker the year adds up to `annualKWh`. Once the home switches to
 * electric cooking, the cooking part alone changes and the rest stays the same.
 */
export class ApplianceLoad {
  /** Electricity used in every step of the year, kWh. */
  readonly perStepKWh: Float32Array;
  /**
   * Heat given off indoors in every step, kWh. It is the electricity used,
   * with cooking counted as if it were electric whatever it runs on: a gas
   * cooker burns more, but more of its heat leaves with the fumes and steam.
   * So the home needs the same heating before and after it switches cooker.
   */
  readonly gainsPerStepKWh: Float32Array;

  constructor(params: ApplianceLoadParams, year: number, steps: number, electricCooking = false) {
    const { cooking } = params;
    checkLength(
      [params.weekdayHalfHourly, params.weekendHalfHourly],
      STEPS_PER_DAY,
      "A half-hourly",
    );
    checkLength([cooking.weekdayHourly, cooking.weekendHourly], HOURS_PER_DAY, "An hourly");
    const days = steps / STEPS_PER_DAY;
    const halfHourly = (hourly: readonly number[]) => hourly.flatMap((value) => [value, value]);
    const cook = perAverageDay(
      halfHourly(cooking.weekdayHourly),
      halfHourly(cooking.weekendHourly),
      year,
      days,
    );
    const all = perAverageDay(params.weekdayHalfHourly, params.weekendHalfHourly, year, days);

    // Today's cooking cannot use more electricity than the home does in all.
    const cookingToday = Math.min(params.annualKWh, cooking.energy[cooking.today].electricKWh);
    const cooker = cookerFor(cooking, electricCooking);
    const cookingNow = cooker === cooking.today ? cookingToday : cooking.energy[cooker].electricKWh;
    const cookingPerDay = cookingNow / DAYS_PER_YEAR;
    const cookingHeatPerDay = cooking.energy.electric.electricKWh / DAYS_PER_YEAR;

    // Everything but cooking: the measured shape with the season, less the cooking in it.
    const other = new Float32Array(steps);
    let total = 0;
    for (let day = 0; day < days; day++) {
      const weekend = isWeekend(year, day);
      const load = weekend ? all.weekend : all.weekday;
      const cooked = weekend ? cook.weekend : cook.weekday;
      const season = 1 + params.seasonalSwing * Math.cos((2 * Math.PI * (day + 1 - 15)) / 365);
      for (let slot = 0; slot < STEPS_PER_DAY; slot++) {
        const value = Math.max(0, load[slot]! * season - cooked[slot]! * cooking.shareOfLoadShape);
        other[day * STEPS_PER_DAY + slot] = value;
        total += value;
      }
    }
    const otherKWh = ((params.annualKWh - cookingToday) * days) / DAYS_PER_YEAR;
    const scale = total > 0 ? otherKWh / total : 0;

    this.perStepKWh = new Float32Array(steps);
    this.gainsPerStepKWh = new Float32Array(steps);
    for (let day = 0; day < days; day++) {
      const cooked = isWeekend(year, day) ? cook.weekend : cook.weekday;
      for (let slot = 0; slot < STEPS_PER_DAY; slot++) {
        const step = day * STEPS_PER_DAY + slot;
        const rest = other[step]! * scale;
        this.perStepKWh[step] = rest + cooked[slot]! * cookingPerDay;
        this.gainsPerStepKWh[step] = rest + cooked[slot]! * cookingHeatPerDay;
      }
    }
  }
}
