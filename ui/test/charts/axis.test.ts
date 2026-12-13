import { describe, expect, it } from "vite-plus/test";
import { snugTicks } from "#src/charts/axis.ts";

describe("snugTicks", () => {
  it("rounds up in small steps rather than to the next thousand", () => {
    expect(snugTicks(0, 4059)).toEqual([0, 1500, 3000, 4500]);
  });

  it("keeps a value that is already round", () => {
    expect(snugTicks(0, 4000)).toEqual([0, 1000, 2000, 3000, 4000]);
  });

  it("takes in values below zero, as when export earns more than imports cost", () => {
    const ticks = snugTicks(-320, 1850);
    expect(ticks[0]).toBeLessThanOrEqual(-320);
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(1850);
    expect(ticks).toContain(0);
  });

  it("always covers its values with between three and six even steps", () => {
    for (const high of [7, 95, 640, 1234, 4603, 12_345]) {
      const ticks = snugTicks(0, high);
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(high);
      expect(ticks.length - 1).toBeGreaterThanOrEqual(3);
      expect(ticks.length - 1).toBeLessThanOrEqual(6);
    }
  });
});
