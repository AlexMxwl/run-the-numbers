import { describe, expect, it } from "vite-plus/test";
import { gridCarbonFactors, lifecycleCarbon } from "@rtn/domain";
import { alignedScales, crossingYear, emissionsRows } from "#src/charts/EmissionsChart.tsx";
import { BUNDLED_DEFAULTS } from "@rtn/api";

const ALL = { solar: true, battery: true, heatPump: true, ev: true };
const SIZES = { solarKWp: 4, batteryKWh: 10, evBatteryKWh: 60 };

describe("emissions chart rows", () => {
  const carbon = lifecycleCarbon(
    BUNDLED_DEFAULTS.embodiedCarbon,
    BUNDLED_DEFAULTS.lifetimeCosts,
    ALL,
    SIZES,
    1_000,
    4_500,
    true,
    {
      gridKg: 1_000,
      baselineGridKg: 600,
      factors: gridCarbonFactors(
        BUNDLED_DEFAULTS.gridPathways,
        "holistic-transition",
        2026,
        BUNDLED_DEFAULTS.lifetimeCosts.periodYears,
      ),
    },
  );
  const rows = emissionsRows(carbon);

  it("runs each side's total up to its lifetime carbon", () => {
    expect(rows).toHaveLength(BUNDLED_DEFAULTS.lifetimeCosts.periodYears);
    expect(rows[0]!.year).toBe("Year 1");
    rows.forEach((row, index) => {
      const before = index === 0 ? { systemTotal: 0, baselineTotal: 0 } : rows[index - 1]!;
      expect(before.systemTotal + row.system).toBeCloseTo(row.systemTotal, 6);
      expect(before.baselineTotal + row.baseline).toBeCloseTo(row.baselineTotal, 6);
    });
    expect(rows.at(-1)!.systemTotal).toBeCloseTo(carbon.lifetimeKg, 6);
    expect(rows.at(-1)!.baselineTotal).toBeCloseTo(carbon.baselineLifetimeKg, 6);
  });

  it("lists what each year is made of, adding up to the year", () => {
    for (const row of rows) {
      const own = row.systemItems.reduce((sum, item) => sum + item.kg, 0);
      expect(own).toBeCloseTo(row.system, 0);
    }
    // Year 1 holds the devices bought on day one, and the year's energy.
    expect(rows[0]!.systemItems.map((item) => item.label)).toEqual(
      expect.arrayContaining([
        "Electric vehicle made",
        "Solar panels made",
        "Heat pump made",
        "Battery made",
        "Grid electricity",
      ]),
    );
    // Every device electric: only grid electricity in use. The baseline burns gas and petrol too.
    expect(rows[1]!.systemItems.map((item) => item.label)).toEqual(["Grid electricity"]);
    expect(rows[1]!.baselineItems.map((item) => item.label)).toEqual([
      "Gas and petrol",
      "Grid electricity",
    ]);
    // No credit for the life left in devices: no year is below zero.
    for (const row of rows) {
      expect(row.system).toBeGreaterThanOrEqual(0);
      expect(row.baseline).toBeGreaterThanOrEqual(0);
    }
  });

  it("splits each year into energy used and devices made", () => {
    for (const row of rows) {
      expect(row.systemUsage + row.systemMade).toBeCloseTo(row.system, 6);
      expect(row.baselineUsage + row.baselineMade).toBeCloseTo(row.baseline, 6);
      // Usage first, as it is at the bottom of the stack.
      const made = row.systemItems.map((item) => item.made);
      expect(made).toEqual([...made].sort((a, b) => Number(a) - Number(b)));
    }
    const total = (key: "systemUsage" | "systemMade") =>
      rows.reduce((sum, row) => sum + row[key], 0);
    expect(total("systemUsage")).toBeCloseTo(carbon.operationalKg, 6);
    expect(total("systemMade")).toBeCloseTo(carbon.embodiedKg, 6);
  });

  it("leaves devices out of the years, the totals and the lists without manufacturing", () => {
    const usage = emissionsRows(carbon, false);
    usage.forEach((row, index) => {
      expect(row.systemMade).toBe(0);
      expect(row.baselineMade).toBe(0);
      expect(row.system).toBeCloseTo(rows[index]!.systemUsage, 6);
      expect(row.baseline).toBeCloseTo(rows[index]!.baselineUsage, 6);
      expect([...row.systemItems, ...row.baselineItems].some((item) => item.made)).toBe(false);
    });
    expect(usage.at(-1)!.systemTotal).toBeCloseTo(carbon.operationalKg, 6);
  });

  it("marks the year the setup's cumulative total falls below the baseline's for good", () => {
    const crossing = crossingYear(carbon)!;
    const index = rows.findIndex((row) => row.year === crossing);
    expect(rows[index]!.systemTotal).toBeLessThanOrEqual(rows[index]!.baselineTotal);
    if (index > 0) {
      expect(rows[index - 1]!.systemTotal).toBeGreaterThan(rows[index - 1]!.baselineTotal);
    }
  });

  it("marks nothing when the setup never rises above the baseline", () => {
    const none = { solar: false, battery: false, heatPump: false, ev: false };
    const flat = lifecycleCarbon(
      BUNDLED_DEFAULTS.embodiedCarbon,
      BUNDLED_DEFAULTS.lifetimeCosts,
      none,
      SIZES,
      4_500,
      4_500,
      true,
    );
    expect(crossingYear(flat)).toBeNull();
  });
});

describe("alignedScales", () => {
  const row = (system: number, systemTotal: number) => ({
    year: "Year 1",
    system,
    baseline: 0,
    systemUsage: system,
    systemMade: 0,
    baselineUsage: 0,
    baselineMade: 0,
    systemTotal,
    baselineTotal: 0,
    systemItems: [],
    baselineItems: [],
  });

  it("puts zero at the same tick on both axes, with round steps", () => {
    const [bars, totals] = alignedScales([row(10_000, 10_000), row(-4_000, 95_000)]);
    expect(bars.ticks).toEqual([-5_000, -2_500, 0, 2_500, 5_000, 7_500, 10_000]);
    expect(totals.ticks).toEqual([-50_000, -25_000, 0, 25_000, 50_000, 75_000, 100_000]);
    expect(bars.ticks.indexOf(0)).toBe(totals.ticks.indexOf(0));
  });

  it("starts both axes at zero when nothing is below it", () => {
    const [bars, totals] = alignedScales([row(3_000, 3_000), row(2_000, 5_000)]);
    expect(bars.domain[0]).toBe(0);
    expect(totals.domain[0]).toBe(0);
  });
});
