import { describe, expect, it } from "vite-plus/test";
import { BUNDLED_DEFAULTS } from "@rtn/api";
import type { LifetimeCosts } from "@rtn/domain";

const DEFAULT_BATTERY = BUNDLED_DEFAULTS.battery;
import { niceTicks, sizeLabel, sizeRows } from "#src/charts/BatterySizeCharts.tsx";
import { DEFAULT_BATTERY_SIZING, batterySizes, sizedBattery } from "#src/inputs/battery-sizes.ts";
import type { RankedRow } from "#src/ranking/ranking.ts";
import {
  SIZES_PAST_BEST,
  type SizeCurve,
  type SizePoint,
  stillGrowing,
} from "#src/ranking/sizing.ts";

/** A size with only the figures the search looks at. */
const at = (
  kWh: number,
  netSavingPounds: number,
  lifetimeKg: number,
  embodiedKg = 0,
): SizePoint => ({
  kWh,
  // A year's saving that grows with size: £100, and £10 a kWh.
  row: { savingPence: 10_000 + kWh * 1_000 } as RankedRow,
  netSavingPounds,
  paybackYears: null,
  lifetimeKg,
  embodiedKg,
});

describe("battery sizes", () => {
  it("steps by 2.5 kWh from 2.5 to 30 kWh by default", () => {
    const sizes = batterySizes(DEFAULT_BATTERY_SIZING);
    expect(sizes).toHaveLength(12);
    expect(sizes[0]).toBe(2.5);
    expect(sizes.at(-1)).toBe(30);
  });

  it("keeps whole steps and at least one size", () => {
    expect(batterySizes({ ...DEFAULT_BATTERY_SIZING, stepKWh: 0.1, largestKWh: 0.3 })).toEqual([
      0.1, 0.2, 0.3,
    ]);
    expect(batterySizes({ ...DEFAULT_BATTERY_SIZING, stepKWh: 5, largestKWh: 2 })).toEqual([5]);
  });

  it("grows the power with the modules, up to the battery's own limit", () => {
    expect(sizedBattery(DEFAULT_BATTERY, 2.5, DEFAULT_BATTERY_SIZING)).toMatchObject({
      capacityKWh: 2.5,
      powerKW: 1.25,
    });
    expect(sizedBattery(DEFAULT_BATTERY, 20, DEFAULT_BATTERY_SIZING).powerKW).toBe(
      DEFAULT_BATTERY.powerKW,
    );
  });
});

describe("growing the battery", () => {
  it("keeps growing until two sizes in a row are past both bests", () => {
    expect(SIZES_PAST_BEST).toBe(2);
    // Best value at the first size, but carbon still falling.
    expect(stillGrowing([at(2.5, 900, 50), at(5, 800, 40), at(7.5, 700, 35)], 12)).toBe(true);
    // Both bests at 5 kWh, two sizes back.
    expect(
      stillGrowing([at(2.5, 800, 50), at(5, 900, 40), at(7.5, 850, 45), at(10, 700, 48)], 12),
    ).toBe(false);
  });

  it("stops at the largest size", () => {
    expect(stillGrowing([at(2.5, 100, 50), at(5, 200, 40)], 2)).toBe(false);
  });
});

describe("battery size chart rows", () => {
  const curve: SizeCurve = {
    setupId: "x",
    points: [at(2.5, 1_000, 9_000, 1_200), at(5, 900, 8_800, 1_400)],
    withoutBattery: at(0, 800, 9_500, 1_000),
    bestForCost: at(2.5, 1_000, 9_000),
    bestForCarbon: at(5, 900, 8_800),
    mayBeLarger: false,
    stoppedEarly: true,
  };

  it("starts with no battery and measures carbon from it", () => {
    const rows = sizeRows(curve);
    expect(rows.map((row) => row.size)).toEqual(["None", "2.5 kWh", "5 kWh"]);
    expect(rows[0]).toMatchObject({ inUse: 0, making: 0, net: 0 });
    // 2.5 kWh: 200 kg more to make, 700 kg less in use.
    expect(rows[1]).toMatchObject({ making: 200, inUse: -700, net: -500 });
    expect(rows[2]!.net).toBe(rows[2]!.inUse + rows[2]!.making);
    // Savings against no battery too: £25 a year more at 2.5 kWh, and £100 less net.
    expect(rows.map((row) => row.yearlySaving)).toEqual([0, 25, 50]);
    expect(rows.map((row) => row.netSaving)).toEqual([0, 200, 100]);
  });

  it("pays the battery back when its own running total is ahead for good", () => {
    const withPositions = (entry: SizePoint, position: number[]): SizePoint => ({
      ...entry,
      row: {
        ...entry.row,
        lifetime: { yearlyPositionPounds: position } as Partial<LifetimeCosts> as LifetimeCosts,
      },
    });
    const rows = sizeRows({
      ...curve,
      withoutBattery: withPositions(curve.withoutBattery!, [-1_000, -500, 0, 500]),
      // £600 behind on day one, then £200 a year ahead of no battery: level at 3 years.
      points: [
        withPositions(curve.points[0]!, [-1_600, -900, -200, 500]),
        withPositions(curve.points[1]!, [-2_000, -1_500, -1_000, -500]),
      ],
    });
    expect(rows[1]!.payback).toBeCloseTo(3);
    expect(rows[2]!.payback).toBeNull();
  });

  it("names sizes without a needless decimal", () => {
    expect(sizeLabel(0)).toBe("None");
    expect(sizeLabel(5)).toBe("5 kWh");
    expect(sizeLabel(7.5)).toBe("7.5 kWh");
  });

  it("puts round ticks around every value, zero included", () => {
    const ticks = niceTicks([-1_800, 1_300, 0]);
    expect(ticks[0]).toBeLessThanOrEqual(-1_800);
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(1_300);
    expect(ticks).toContain(0);
    expect(ticks.length).toBeLessThanOrEqual(7);
  });
});
