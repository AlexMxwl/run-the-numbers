import { describe, expect, it } from "vite-plus/test";
import { STEP_HOURS } from "#src/shared/time.ts";
import { SolarArray } from "#src/simulation/devices/solar.ts";
import { DEFAULT_SOLAR } from "#src/simulation/household.ts";

describe("solar array", () => {
  const solar = new SolarArray(DEFAULT_SOLAR);

  it("generates nothing in the dark", () => {
    expect(solar.generateDcKWh(0, 10)).toBe(0);
  });

  it("makes its peak rating at 1,000 W/m² with cells at 25 °C", () => {
    // Air at 25 °C minus the cell's rise above air, so the cells sit at 25 °C.
    const airForCellsAt25 = 25 - (1000 * (DEFAULT_SOLAR.nominalCellTemperatureC - 20)) / 800;
    // Energy = power × time: kWp × hours per step = kWh per step.
    expect(solar.generateDcKWh(1000, airForCellsAt25)).toBeCloseTo(
      DEFAULT_SOLAR.peakKW * STEP_HOURS,
      6,
    );
  });

  it("produces less when hot", () => {
    expect(solar.generateDcKWh(800, 30)).toBeLessThan(solar.generateDcKWh(800, 0));
  });

  it("reports its inverter limit per step", () => {
    expect(solar.inverterStepKWh).toBeCloseTo(DEFAULT_SOLAR.inverterKW * STEP_HOURS, 9);
  });
});
