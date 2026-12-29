import type { ScenarioResult } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { type SpreadAxis, spreadAxes, tooltipOrder } from "#src/charts/SpreadChart.tsx";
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
        solarToBatteryKWh: 0,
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
describe("spreadAxes", () => {
  const width = (axis: SpreadAxis) => axis.domain[1] - axis.domain[0];
  /** Where a value sits up its axis, 0 at the bottom and 1 at the top. */
  const height = (axis: SpreadAxis, value: number) => (value - axis.domain[0]) / width(axis);

  it("holds every year, with round ticks inside, without starting at zero", () => {
    const [axis] = spreadAxes([{ label: "a", ...spreadOf([1234, 1310, 1402]) }]);
    expect(axis!.domain[0]).toBeLessThan(1234);
    expect(axis!.domain[0]).toBeGreaterThan(0);
    expect(axis!.domain[1]).toBeGreaterThan(1402);
    expect(axis!.ticks.length).toBeGreaterThan(1);
    for (const tick of axis!.ticks) {
      expect(tick).toBeGreaterThanOrEqual(axis!.domain[0]);
      expect(tick).toBeLessThanOrEqual(axis!.domain[1]);
    }
  });

  it("gives every box the same width of axis, so their heights compare", () => {
    const axes = spreadAxes([
      { label: "a", ...spreadOf([3800, 3970]) },
      { label: "b", ...spreadOf([1714, 1834]) },
    ]);
    expect(width(axes[0]!)).toBe(width(axes[1]!));
  });

  it("spaces its ticks evenly from end to end, so gridlines line up with the chart beside it", () => {
    const baseline = { label: "baseline", ...spreadOf([3670, 3914, 4140]) };
    const setup = { label: "setup", ...spreadOf([1140, 1230, 1310]) };
    for (const intervals of [3, 4, 5, 6]) {
      const axes = spreadAxes([baseline, setup], intervals);
      for (const [axis, row] of [
        [axes[0]!, baseline],
        [axes[1]!, setup],
      ] as const) {
        expect(axis.ticks).toHaveLength(intervals + 1);
        axis.ticks.forEach((tick, index) =>
          expect(height(axis, tick)).toBeCloseTo(index / intervals, 9),
        );
        expect(height(axis, row.min)).toBeGreaterThan(0);
        expect(height(axis, row.max)).toBeLessThan(1);
      }
    }
  });

  it("does not run below zero for amounts that never do, but does for those that do", () => {
    const [near] = spreadAxes([{ label: "a", ...spreadOf([2, 90]) }], 3);
    expect(near!.domain[0]).toBe(0);
    const [credit] = spreadAxes([{ label: "a", ...spreadOf([-120, 40]) }], 3);
    expect(credit!.domain[0]).toBeLessThan(-120);
    expect(credit!.domain[1]).toBeGreaterThan(40);
  });

  it("still gives an axis when every year is the same", () => {
    const [axis] = spreadAxes([{ label: "a", ...spreadOf([500, 500]) }]);
    expect(axis!.ticks.length).toBeGreaterThan(1);
    expect(axis!.domain[0]).toBeLessThan(500);
    expect(axis!.domain[1]).toBeGreaterThan(500);
  });
});

describe("tooltipOrder", () => {
  const labels = (values: number[]) => tooltipOrder(spreadOf(values)).map((entry) => entry.label);

  it("lists the figures from highest to lowest, the average above the median when higher", () => {
    // Median 2, average 3.4.
    expect(labels([1, 2, 2, 3, 9])).toEqual([
      "Highest",
      "Upper quartile",
      "Average",
      "Median",
      "Lower quartile",
      "Lowest",
    ]);
  });

  it("puts the median above the average when it is higher", () => {
    // Median 8, average 6.6.
    expect(labels([1, 7, 8, 8, 9]).slice(2, 4)).toEqual(["Median", "Average"]);
  });
});

describe("naming the setup", () => {
  it("names the baseline's own row as the baseline when it is opened alone", () => {
    const years = [year(100_00, 500, 3000, 0), year(120_00, 600, 3200, 0)];
    expect(costSpread(years, undefined, BASELINE_NAME).map((row) => row.label)).toEqual([
      BASELINE_NAME,
    ]);
  });
});
