import { describe, expect, it } from "vite-plus/test";
import { STEP_HOURS, STEPS_PER_DAY, dayOfWeek, stepsInYear } from "#src/shared/time.ts";
import {
  ElectricVehicle,
  type ElectricVehicleParams,
} from "#src/simulation/devices/electric-vehicle.ts";
import { type VehicleDay, tripKm, weekdayCommute } from "#src/simulation/devices/vehicle-use.ts";
import { TEST_EV } from "../../test-household.ts";

const HOME: VehicleDay = { homeAllDay: true, departureSlot: 16, returnSlot: 36 };
const out = (departureSlot: number, returnSlot: number): VehicleDay => ({
  homeAllDay: false,
  departureSlot,
  returnSlot,
});

/**
 * These tests check rules that must hold for any commute, rather than
 * expected values at hand-picked steps. Each rule runs over a whole year for
 * several parameter sets, and works out what to expect from the parameters.
 */
const CASES: Record<string, ElectricVehicleParams> = {
  default: TEST_EV,
  "early, short commute": { ...TEST_EV, week: weekdayCommute(12, 26), kmPerYear: 2_610 },
  "late, long commute": { ...TEST_EV, week: weekdayCommute(20, 44), kmPerYear: 39_150 },
  "trip longer than the battery": { ...TEST_EV, batteryKWh: 20, kmPerYear: 78_300 },
  "small, slow charger": { ...TEST_EV, chargerKW: 2.3, chargingEfficiency: 0.85 },
  // Sunday first. Home on Monday and Friday, a half day on Wednesday, out on Saturday.
  "different each day": {
    ...TEST_EV,
    week: [HOME, HOME, out(16, 36), out(16, 26), out(14, 40), HOME, out(20, 30)],
  },
  // Each trip ends the next morning, Friday's on a Saturday.
  "night shifts": { ...TEST_EV, week: weekdayCommute(42, 14) },
  "never goes out": { ...TEST_EV, week: Array.from({ length: 7 }, () => HOME) },
};

/** An ordinary year and a leap year. */
const YEARS = [2025, 2028];

/** Whether the car should be away at `step`, worked out from the parameters alone. */
function expectedAway(params: ElectricVehicleParams, year: number, step: number): boolean {
  const day = Math.floor(step / STEPS_PER_DAY);
  const slot = step % STEPS_PER_DAY;
  const today = params.week[dayOfWeek(year, day)]!;
  const overnight = (trip: VehicleDay) => trip.returnSlot <= trip.departureSlot;
  if (
    !today.homeAllDay &&
    slot >= today.departureSlot &&
    (overnight(today) || slot < today.returnSlot)
  )
    return true;
  if (day === 0) return false;
  // Still out on the trip that started yesterday.
  const yesterday = params.week[dayOfWeek(year, day - 1)]!;
  return !yesterday.homeAllDay && overnight(yesterday) && slot < yesterday.returnSlot;
}

/**
 * Step through a whole year, charging as fast as allowed whenever plugged in,
 * and call `check` after each step with the charge level before charging and
 * the energy drawn from the wall.
 */
function driveYear(
  params: ElectricVehicleParams,
  year: number,
  check: (ev: ElectricVehicle, step: number, beforeKWh: number, drawnKWh: number) => void,
): void {
  const steps = stepsInYear(year);
  const ev = new ElectricVehicle(params, year, steps);
  for (let step = 0; step < steps; step++) {
    ev.advance(step);
    const beforeKWh = ev.stateOfChargeKWh;
    const drawnKWh = ev.maxChargeKWh();
    ev.apply(drawnKWh);
    check(ev, step, beforeKWh, drawnKWh);
  }
}

describe("electric vehicle", () => {
  for (const [name, params] of Object.entries(CASES)) {
    for (const year of YEARS) {
      describe(`${name}, ${year}`, () => {
        it("is away exactly during the hours set for each day", () => {
          const wrong: number[] = [];
          driveYear(params, year, (ev, step) => {
            if (ev.pluggedIn === expectedAway(params, year, step)) wrong.push(step);
          });
          expect(wrong).toEqual([]);
        });

        it("loses one trip's energy on each return, never going below empty", () => {
          const tripKWh = tripKm(params, year) * params.kWhPerKm;
          let previousKWh = params.batteryKWh * params.targetFraction;
          let wasAway = false;
          let returns = 0;
          const wrong: string[] = [];
          driveYear(params, year, (ev, step, beforeKWh) => {
            if (wasAway && ev.pluggedIn) {
              returns++;
              const expectedKWh = Math.max(0, previousKWh - tripKWh);
              if (Math.abs(beforeKWh - expectedKWh) > 1e-6) {
                wrong.push(`step ${step}: ${beforeKWh} kWh, expected ${expectedKWh} kWh`);
              }
            }
            if (ev.stateOfChargeKWh < 0) wrong.push(`step ${step}: below empty`);
            wasAway = !ev.pluggedIn;
            previousKWh = ev.stateOfChargeKWh;
          });
          expect(wrong).toEqual([]);
          // One return for each day out: 52 weeks of them, give or take a day or two.
          const daysOut = params.week.filter((day) => !day.homeAllDay).length;
          expect(Math.abs(returns - 52 * daysOut)).toBeLessThanOrEqual(2);
        });

        it("only charges when plugged in, within the charger's limit, and never past the target", () => {
          const targetKWh = params.batteryKWh * params.targetFraction;
          // Energy = power × time: kW × hours per step = kWh per step.
          const chargerStepKWh = params.chargerKW * STEP_HOURS;
          const wrong: string[] = [];
          driveYear(params, year, (ev, step, beforeKWh, drawnKWh) => {
            if (!ev.pluggedIn && drawnKWh > 0) wrong.push(`step ${step}: charged while away`);
            if (drawnKWh > chargerStepKWh + 1e-9) wrong.push(`step ${step}: over charger limit`);
            if (ev.stateOfChargeKWh > targetKWh + 1e-6) wrong.push(`step ${step}: past target`);
            // Only part of the energy drawn from the wall reaches the battery.
            const storedKWh = ev.stateOfChargeKWh - beforeKWh;
            if (Math.abs(storedKWh - drawnKWh * params.chargingEfficiency) > 1e-6) {
              wrong.push(`step ${step}: charging efficiency not applied`);
            }
          });
          expect(wrong).toEqual([]);
        });

        it("counts down to its next departure", () => {
          const wrong: number[] = [];
          driveYear(params, year, (ev, step) => {
            const leavesNextStep = ev.pluggedIn && expectedAway(params, year, step + 1);
            if (leavesNextStep && ev.stepsUntilDeparture !== 1) wrong.push(step);
          });
          expect(wrong).toEqual([]);
        });
      });
    }
  }

  it("takes both trips' energy off when one runs into the next, with no charging in between", () => {
    // 2025 starts on a Wednesday: out from 10:00 to 09:30 the next day, but Thursday leaves at 08:00.
    const week = [HOME, HOME, HOME, out(20, 19), out(16, 36), HOME, HOME];
    const ev = new ElectricVehicle({ ...TEST_EV, week }, 2025, 7 * STEPS_PER_DAY);
    const fullKWh = ev.stateOfChargeKWh;
    const tripKWh = tripKm({ ...TEST_EV, week }, 2025) * TEST_EV.kWhPerKm;
    for (let step = 0; step < STEPS_PER_DAY + 36; step++) {
      ev.advance(step);
      expect(ev.pluggedIn, `step ${step}`).toBe(step < 20);
    }
    ev.advance(STEPS_PER_DAY + 36);
    expect(ev.pluggedIn).toBe(true);
    expect(ev.stateOfChargeKWh).toBeCloseTo(fullKWh - 2 * tripKWh, 9);
  });
});
