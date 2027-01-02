/**
 * How the household uses its vehicle over a week, whichever vehicle it is:
 * the days it goes out, when, and how far. An electric vehicle can charge at
 * home the rest of the time; the baseline's petrol car drives the same trips.
 */
import { STEPS_PER_DAY, dayOfWeek } from "#src/shared/time.ts";

/** One day of the week. */
export interface VehicleDay {
  /** True if the vehicle stays at home all day, so makes no trip. The times are then ignored. */
  readonly homeAllDay: boolean;
  /** Half-hour slot when it leaves (16 = 08:00). */
  readonly departureSlot: number;
  /**
   * Half-hour slot when it is back (36 = 18:00). At or before the departure
   * slot, it is back at that time the next day, as after a night shift.
   */
  readonly returnSlot: number;
}

export interface VehicleUse {
  /** Kilometres driven on each day it goes out. */
  readonly tripKm: number;
  /** Seven days, in the order of dayOfWeek: Sunday first. */
  readonly week: readonly VehicleDay[];
}

/** The same hours away from Monday to Friday, and at home all weekend. */
export function weekdayCommute(departureSlot: number, returnSlot: number): VehicleDay[] {
  return Array.from({ length: 7 }, (_, weekday) => ({
    homeAllDay: weekday === 0 || weekday === 6,
    departureSlot,
    returnSlot,
  }));
}

/** True if a day's trip ends the next day. */
export function returnsNextDay({ departureSlot, returnSlot }: VehicleDay): boolean {
  return returnSlot <= departureSlot;
}

/** True if the vehicle makes a trip on day `day` (0 = 1 January) of `year`. */
export function goesOut(week: readonly VehicleDay[], year: number, day: number): boolean {
  return !week[dayOfWeek(year, day)]!.homeAllDay;
}

/** Kilometres driven in an average year of 365.25 days. */
export function kmPerYear({ tripKm, week }: VehicleUse): number {
  const daysOut = week.filter((day) => !day.homeAllDay).length;
  return (tripKm * daysOut * 365.25) / 7;
}

/**
 * The step each trip of the year starts at and the step it ends at, in
 * order. A trip that would still be under way when the next one starts ends
 * then, with no time at home in between.
 */
export function tripsInYear(
  week: readonly VehicleDay[],
  year: number,
  days: number,
): { readonly departures: number[]; readonly returns: number[] } {
  const departures: number[] = [];
  const returns: number[] = [];
  for (let day = 0; day < days; day++) {
    if (!goesOut(week, year, day)) continue;
    const today = week[dayOfWeek(year, day)]!;
    const departure = day * STEPS_PER_DAY + today.departureSlot;
    const previous = returns.length - 1;
    if (previous >= 0) returns[previous] = Math.min(returns[previous]!, departure);
    departures.push(departure);
    returns.push((day + (returnsNextDay(today) ? 1 : 0)) * STEPS_PER_DAY + today.returnSlot);
  }
  return { departures, returns };
}
