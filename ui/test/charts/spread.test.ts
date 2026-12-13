import type { ScenarioResult } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { axisTicks } from "#src/charts/SpreadChart.tsx";
import { BASELINE_NAME, SYSTEM_NAME } from "#src/charts/comparison.ts";
import {
  GENERATION_NAME,
  USE_NAME,
  carbonSpread,
  costSpread,
  electricitySpread,
  generationSpread,
  spreadOf,
  useSpread,
} from "#src/charts/spread.ts";

describe("spreadOf", () => {
  it("gives the best and worst year and the average, whatever order the years come in", () => {
    expect(spreadOf([5, 1, 4, 2, 3])).toEqual({
      min: 1,
      lowerQuartile: 2,
      median: 3,
      upperQuartile: 4,
      max: 5,
      mean: 3,
      years: 5,
    });
  });

  it("interpolates quartiles between years, as a spreadsheet's QUARTILE.INC does", () => {
    expect(spreadOf([10, 20, 30, 40])).toMatchObject({
      lowerQuartile: 17.5,
      median: 25,
      upperQuartile: 32.5,
      mean: 25,
    });
  });

  it("reads one year as a single point", () => {
    expect(spreadOf([7])).toMatchObject({ min: 7, median: 7, max: 7, mean: 7, years: 1 });
  });

  it("refuses no years", () => {
    expect(() => spreadOf([])).toThrow();
  });
});

/** Just enough of a run for the spreads: its annual totals and whole-home comparison. */
function year(costPence: number, carbonKg: number, usedKWh: number, solarKWh: number) {
  return {
    id: "run",
    accounts: {
      monthly: [],
      annual: {
        applianceLoadKWh: usedKWh,
        heatingKWh: 0,
        hotWaterKWh: 0,
        legionellaKWh: 0,
        evKWh: 0,
        solarKWh,
      },
    },
    comparison: { system: { totalCostPence: costPence, totalCarbonKg: carbonKg } },
  } as unknown as ScenarioResult;
}

describe("yearly spreads", () => {
  const setup = [
    year(100_00, 500, 3000, 0),
    year(120_00, 600, 3200, 0),
    year(110_00, 550, 3100, 0),
  ];
  const baseline = [
    year(200_00, 2000, 2700, 0),
    year(260_00, 2400, 2900, 0),
    year(230_00, 2200, 2800, 0),
  ];

  it("puts the baseline first, in pounds, as the yearly chart's bars are", () => {
    const rows = costSpread(setup, baseline);
    expect(rows.map((row) => row.label)).toEqual([BASELINE_NAME, SYSTEM_NAME]);
    expect(rows[0]).toMatchObject({ min: 200, max: 260, mean: 230 });
    expect(rows[1]).toMatchObject({ min: 100, max: 120, mean: 110 });
  });

  it("shows the setup alone without a baseline", () => {
    const rows = carbonSpread(setup);
    expect(rows.map((row) => row.label)).toEqual([SYSTEM_NAME]);
    expect(rows[0]).toMatchObject({ min: 500, max: 600, mean: 550, years: 3 });
  });

  it("measures use from every end use", () => {
    expect(useSpread(setup)).toMatchObject({ min: 3000, max: 3200, mean: 3100 });
  });

  it("has no generation without solar", () => {
    expect(generationSpread(setup)).toBeUndefined();
    expect(generationSpread([year(0, 0, 3000, 3500), year(0, 0, 3100, 3900)])).toMatchObject({
      min: 3500,
      max: 3900,
    });
  });

  it("plots use alone without solar, and generation beside it with solar", () => {
    expect(electricitySpread(setup).map((row) => row.label)).toEqual([USE_NAME]);
    const solar = [year(0, 0, 3000, 3500), year(0, 0, 3100, 3900)];
    expect(electricitySpread(solar).map((row) => row.label)).toEqual([USE_NAME, GENERATION_NAME]);
  });
});
describe("axisTicks", () => {
  const steps = (ticks: number[]) => ticks.slice(1).map((tick, index) => tick - ticks[index]!);

  it("brackets every year in round steps, without starting at zero", () => {
    const [ticks] = axisTicks([{ label: "a", ...spreadOf([1234, 1310, 1402]) }]);
    expect(ticks![0]).toBeLessThan(1234);
    expect(ticks![0]).toBeGreaterThan(0);
    expect(ticks!.at(-1)).toBeGreaterThan(1402);
    expect(new Set(steps(ticks!)).size).toBe(1);
  });

  it("gives each box its own axis on one scale, so widths compare", () => {
    const [low, high] = axisTicks([
      { label: "a", ...spreadOf([100, 140]) },
      { label: "b", ...spreadOf([3000, 3010]) },
    ]);
    expect(low![0]).toBeLessThanOrEqual(100);
    expect(low!.at(-1)).toBeGreaterThanOrEqual(140);
    expect(high![0]).toBeLessThanOrEqual(3000);
    expect(high!.at(-1)).toBeGreaterThanOrEqual(3010);
    expect(low!.length).toBe(high!.length);
    expect(steps(low!)).toEqual(steps(high!));
  });

  it("still gives an axis when every year is the same", () => {
    const [ticks] = axisTicks([{ label: "a", ...spreadOf([500, 500]) }]);
    expect(ticks!.length).toBeGreaterThan(1);
    expect(ticks![0]).toBeLessThan(500);
    expect(ticks!.at(-1)).toBeGreaterThan(500);
  });
});
