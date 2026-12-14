/**
 * Simulation time. A simulated year is a sequence of fixed-length steps
 * (intervals) starting at 00:00 UTC on 1 January. Step number `step` covers
 * [start + step * STEP_MINUTES, start + (step + 1) * STEP_MINUTES).
 *
 * UK clock changes are deliberately ignored for now: every day has
 * exactly STEPS_PER_DAY steps.
 */

/** Length of one simulation step (interval), in minutes. */
export const STEP_MINUTES = 30;

/** Length of one simulation step (interval), in hours. Multiply kW by this to get kWh. */
export const STEP_HOURS = STEP_MINUTES / 60;

/** Number of steps in one day. */
export const STEPS_PER_DAY = (24 * 60) / STEP_MINUTES;

/** True if `year` is a leap year in the Gregorian calendar. */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Number of days in `year`. */
export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

/** Number of steps in `year`: 17,520 for a common year, 17,568 for a leap year. */
export function stepsInYear(year: number): number {
  return daysInYear(year) * STEPS_PER_DAY;
}

/**
 * Month (0 = January ... 11 = December) of every step in `year`, precomputed
 * once so that accounting can roll half-hourly values up into months with a
 * plain array lookup instead of date arithmetic inside the loop.
 */
export function monthOfStep(year: number): Uint8Array {
  const months = new Uint8Array(stepsInYear(year));
  let step = 0;
  for (let month = 0; month < 12; month++) {
    const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const end = step + days * STEPS_PER_DAY;
    months.fill(month, step, end);
    step = end;
  }
  return months;
}

/** Day of the week (0 = Sunday ... 6 = Saturday) of day `day` (0 = 1 January) in `year`. */
export function dayOfWeek(year: number, day: number): number {
  return (new Date(Date.UTC(year, 0, 1)).getUTCDay() + day) % 7;
}

/** True if day `day` (0 = 1 January) of `year` is a Saturday or Sunday. */
export function isWeekend(year: number, day: number): boolean {
  const weekday = dayOfWeek(year, day);
  return weekday === 0 || weekday === 6;
}

/** Weekdays in an average year: 365.25 days, five in every seven. */
export const WEEKDAYS_PER_YEAR = (365.25 * 5) / 7;
