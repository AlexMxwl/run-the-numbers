import { describe, expect, it } from "vite-plus/test";
import {
  GRID_PATHWAYS,
  GRID_PATHWAY_INTENSITY,
  gridCarbonFactors,
  pathwayIntensity,
} from "#src/economics/grid-pathways.ts";

describe("pathwayIntensity", () => {
  it("gives each pathway's published figure in a year it lists", () => {
    for (const [pathway, points] of Object.entries(GRID_PATHWAY_INTENSITY)) {
      for (const [year, gPerKWh] of points) {
        expect(pathwayIntensity(pathway as keyof typeof GRID_PATHWAY_INTENSITY, year)).toBe(
          gPerKWh,
        );
      }
    }
  });

  it("keeps the first and last figures outside the years listed", () => {
    expect(pathwayIntensity("falling-behind", 2000)).toBe(pathwayIntensity("falling-behind", 2024));
    expect(pathwayIntensity("falling-behind", 2080)).toBe(pathwayIntensity("falling-behind", 2050));
  });

  it("falls from year to year on every pathway", () => {
    for (const pathway of GRID_PATHWAYS) {
      if (pathway === "today") continue;
      for (let year = 2025; year <= 2050; year++) {
        expect(pathwayIntensity(pathway, year)).toBeLessThanOrEqual(
          pathwayIntensity(pathway, year - 1),
        );
      }
    }
  });
});

describe("gridCarbonFactors", () => {
  it("keeps today's grid throughout", () => {
    expect(gridCarbonFactors("today", 2026, 3)).toEqual([1, 1, 1]);
  });

  it("starts from the simulated year and gets cleaner", () => {
    const factors = gridCarbonFactors("holistic-transition", 2026, 20);
    expect(factors).toHaveLength(20);
    expect(factors[0]).toBe(1);
    for (let year = 1; year < factors.length; year++) {
      expect(factors[year]!).toBeLessThanOrEqual(factors[year - 1]!);
    }
  });

  it("never goes below zero, though the pathway does", () => {
    expect(pathwayIntensity("electric-engagement", 2050)).toBeLessThan(0);
    const factors = gridCarbonFactors("electric-engagement", 2026, 40);
    expect(Math.min(...factors)).toBe(0);
  });

  it("holds the last year's intensity beyond the data", () => {
    const factors = gridCarbonFactors("falling-behind", 2040, 25);
    expect(factors.at(-1)).toBeCloseTo(factors[10]!);
  });
});
