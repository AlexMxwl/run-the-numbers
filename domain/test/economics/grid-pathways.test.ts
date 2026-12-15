import { describe, expect, it } from "vite-plus/test";
import {
  GRID_PATHWAY_FIRST_YEAR,
  GRID_PATHWAY_INTENSITY,
  gridCarbonFactors,
  pathwayIntensity,
} from "#src/economics/grid-pathways.ts";

describe("pathwayIntensity", () => {
  it("covers every year from 2024 to 2050 on every pathway", () => {
    for (const series of Object.values(GRID_PATHWAY_INTENSITY)) {
      expect(GRID_PATHWAY_FIRST_YEAR + series.length - 1).toBe(2050);
      expect(series[0]).toBe(117.9);
    }
  });

  it("gives NESO's figures", () => {
    expect(pathwayIntensity("holistic-transition", 2030)).toBe(14.3);
    expect(pathwayIntensity("falling-behind", 2050)).toBe(30.9);
  });

  it("keeps the nearest year's figure outside the data", () => {
    expect(pathwayIntensity("falling-behind", 2000)).toBe(117.9);
    expect(pathwayIntensity("falling-behind", 2080)).toBe(30.9);
  });

  it("never goes below zero, as removals by carbon capture are left out", () => {
    for (const series of Object.values(GRID_PATHWAY_INTENSITY)) {
      expect(Math.min(...series)).toBeGreaterThan(0);
    }
  });
});

describe("gridCarbonFactors", () => {
  it("keeps today's grid throughout", () => {
    expect(gridCarbonFactors("today", 2026, 3)).toEqual([1, 1, 1]);
  });

  it("is the intensity in each year over the first year's", () => {
    const factors = gridCarbonFactors("holistic-transition", 2026, 20);
    expect(factors).toHaveLength(20);
    expect(factors[0]).toBe(1);
    expect(factors[4]).toBeCloseTo(14.3 / 40.6);
    expect(factors[19]).toBeCloseTo(1.6 / 40.6);
  });

  it("holds the last year's intensity beyond the data", () => {
    const factors = gridCarbonFactors("falling-behind", 2040, 25);
    expect(factors.at(-1)).toBeCloseTo(factors[10]!);
  });
});
