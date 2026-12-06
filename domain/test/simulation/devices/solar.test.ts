import { describe, expect, it } from "vite-plus/test";
import { SolarArray } from "../../../src/simulation/devices/solar.ts";
import { DEFAULT_SOLAR } from "../../../src/simulation/household.ts";

describe("solar array", () => {
  const solar = new SolarArray(DEFAULT_SOLAR);

  it("generates nothing in the dark", () => {
    expect(solar.generate(0, 10)).toBe(0);
  });

  it("gives about kWp × inverter efficiency at 1,000 W/m² and 25 °C cells", () => {
    // Air at 25 °C minus the cell's rise above air, so the cells sit at 25 °C.
    const airForCellsAt25 = 25 - (1000 * (DEFAULT_SOLAR.nominalCellTemperatureC - 20)) / 800;
    expect(solar.generate(1000, airForCellsAt25)).toBeCloseTo(4 * 0.96 * 0.5, 6);
  });

  it("produces less when hot", () => {
    expect(solar.generate(800, 30)).toBeLessThan(solar.generate(800, 0));
  });
});
