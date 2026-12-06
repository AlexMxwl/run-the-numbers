import type { Conditions } from "../src/shared/conditions.ts";
import { STEP_HOURS, STEPS_PER_DAY, stepsInYear } from "../src/shared/time.ts";

export type FixtureTariff = "flat" | "time-of-use";

/**
 * A simple, smooth year of conditions for domain tests, so they do not
 * depend on the synthetic generators in @rtn/api: sine-wave temperature and
 * carbon intensity, a midday bell of sunshine, and a flat or two-rate price.
 */
export function fixtureConditions(tariff: FixtureTariff = "time-of-use", year = 2025): Conditions {
  const steps = stepsInYear(year);
  const temperatureC = new Float32Array(steps);
  const irradianceWm2 = new Float32Array(steps);
  const carbonGPerKWh = new Float32Array(steps);
  const importPencePerKWh = new Float32Array(steps);
  const exportPencePerKWh = new Float32Array(steps).fill(15);

  for (let step = 0; step < steps; step++) {
    const day = Math.floor(step / STEPS_PER_DAY);
    const slot = step % STEPS_PER_DAY;
    const hour = (slot + 0.5) * STEP_HOURS;
    const winter = Math.cos((2 * Math.PI * (day + 1 - 15)) / 365);
    temperatureC[step] = 10 - 6.5 * winter + 3 * Math.cos((2 * Math.PI * (hour - 15)) / 24);
    const daylight = Math.sin((Math.PI * (hour - 6)) / 12);
    irradianceWm2[step] = daylight > 0 ? 700 * daylight * (0.6 - 0.4 * winter) : 0;
    carbonGPerKWh[step] = 150 + 40 * winter;
    importPencePerKWh[step] = tariff === "flat" || (slot >= 11 && slot < 47) ? 30 : 7;
    if (tariff === "flat") importPencePerKWh[step] = 25;
  }

  return {
    year,
    steps,
    temperatureC,
    irradianceWm2,
    carbonGPerKWh,
    importPencePerKWh,
    exportPencePerKWh,
    standingChargePencePerDay: 55,
  };
}

export const ALL_DEVICES = { solar: true, battery: true, heatPump: true, ev: true } as const;
