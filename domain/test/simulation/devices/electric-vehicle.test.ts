import { describe, expect, it } from "vite-plus/test";
import { STEP_HOURS, STEPS_PER_DAY, isWeekend, stepsInYear } from "../../../src/shared/time.ts";
import {
  ElectricVehicle,
  type ElectricVehicleParams,
} from "../../../src/simulation/devices/electric-vehicle.ts";
import { DEFAULT_EV } from "../../../src/simulation/household.ts";

/**
 * These tests check rules that must hold for any commute, rather than
 * expected values at hand-picked steps. Each rule runs over a whole year for
 * several parameter sets, and works out what to expect from the parameters.
 */
const CASES: Record<string, ElectricVehicleParams> = {
  default: DEFAULT_EV,
  "early, short commute": { ...DEFAULT_EV, departureSlot: 12, returnSlot: 26, weekdayKm: 10 },
  "late, long commute": { ...DEFAULT_EV, departureSlot: 20, returnSlot: 44, weekdayKm: 150 },
  "trip longer than the battery": { ...DEFAULT_EV, batteryKWh: 20, weekdayKm: 300 },
  "small, slow charger": { ...DEFAULT_EV, chargerKW: 2.3, chargingEfficiency: 0.85 },
};

/** An ordinary year and a leap year. */
const YEARS = [2025, 2028];

/** Whether the car should be away at `step`, worked out from the parameters alone. */
function expectedAway(params: ElectricVehicleParams, year: number, step: number): boolean {
  const day = Math.floor(step / STEPS_PER_DAY);
  const slot = step % STEPS_PER_DAY;
  return !isWeekend(year, day) && slot >= params.departureSlot && slot < params.returnSlot;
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
        it("is away exactly during weekday commuting hours", () => {
          const wrong: number[] = [];
          driveYear(params, year, (ev, step) => {
            if (ev.pluggedIn === expectedAway(params, year, step)) wrong.push(step);
          });
          expect(wrong).toEqual([]);
        });

        it("loses one trip's energy on each return, never going below empty", () => {
          const tripKWh = params.weekdayKm * params.kWhPerKm;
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
          // Every weekday has one return: 52 weeks × 5 days, give or take a day or two.
          expect(returns).toBeGreaterThanOrEqual(260);
          expect(returns).toBeLessThanOrEqual(262);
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
});
