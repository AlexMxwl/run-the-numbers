import { describe, expect, it } from "vite-plus/test";
import { type Variant, variants } from "#src/ranking/permutations.ts";
import {
  type RankedRow,
  againstBaseline,
  isBaseline,
  bestPerDeviceSet,
  rebaseComparison,
  sortRows,
} from "#src/ranking/ranking.ts";

function row(variant: Variant, cost: number, carbon: number, intensity: number | null = 100) {
  return {
    variant,
    totalCostPence: cost,
    costParts: { home: cost, transport: 0 },
    savingPence: 1000 - cost,
    savingParts: { home: 1000 - cost, transport: 0 },
    totalCarbonKg: carbon,
    carbonParts: { home: carbon, transport: 0 },
    carbonSavedKg: 500 - carbon,
    carbonSavedParts: { home: 500 - carbon, transport: 0 },
    electricityCostPence: cost,
    gridImportKWh: 1,
    gridImportParts: { home: 1, transport: 0 },
    gridIntensityGPerKWh: intensity,
    gridExportKWh: 0,
    gridExportParts: { home: 0, transport: 0 },
    selfConsumedKWh: 0,
    selfConsumedParts: { home: 0, transport: 0 },
    consumptionKWh: 1,
    consumptionParts: { home: 1, transport: 0 },
    selfSufficiency: 0,
    lifetime: null,
  } satisfies RankedRow;
}

const [a, b, c] = variants().filter((variant) => variant.deviceSet.key === "solar+ac-battery");

describe("sorting", () => {
  const rows = [row(a!, 300, 10), row(b!, 100, 30, null), row(c!, 200, 20)];

  it("sorts by cost either way", () => {
    const cheapest = sortRows(rows, { key: "totalCostPence", direction: "ascending" });
    expect(cheapest.map((r) => r.totalCostPence)).toEqual([100, 200, 300]);
    const dearest = sortRows(rows, { key: "totalCostPence", direction: "descending" });
    expect(dearest.map((r) => r.totalCostPence)).toEqual([300, 200, 100]);
  });

  it("puts missing values last in both directions", () => {
    for (const direction of ["ascending", "descending"] as const) {
      const sorted = sortRows(rows, { key: "gridIntensityGPerKWh", direction });
      expect(sorted.at(-1)!.gridIntensityGPerKWh).toBeNull();
    }
  });

  it("leaves the input alone", () => {
    sortRows(rows, { key: "totalCarbonKg", direction: "ascending" });
    expect(rows.map((r) => r.totalCostPence)).toEqual([300, 100, 200]);
  });
});

describe("best variant of each device set", () => {
  it("picks cost and carbon separately", () => {
    const rows = [row(a!, 300, 10), row(b!, 100, 30), row(c!, 200, 20)];
    expect(bestPerDeviceSet(rows, "cost").map((r) => r.variant.id)).toEqual([b!.id]);
    expect(bestPerDeviceSet(rows, "carbon").map((r) => r.variant.id)).toEqual([a!.id]);
  });
});

describe("savings against the baseline", () => {
  it("measures every row from today's home on the flat tariff", () => {
    const [baseline] = variants().filter((variant) => variant.deviceSet.key === "none");
    expect(baseline!.tariff).toBe("flat");
    const rows = [row(b!, 450, 60), row(baseline!, 400, 50), row(a!, 300, 20)];
    const measured = againstBaseline(rows);
    expect(measured.map((r) => r.savingPence)).toEqual([-50, 0, 100]);
    expect(measured.map((r) => r.carbonSavedKg)).toEqual([-10, 0, 30]);
    expect(rows.filter(isBaseline).map((r) => r.variant.id)).toEqual([baseline!.id]);
  });

  it("leaves the rows alone if the baseline was not run", () => {
    const rows = [row(a!, 300, 20)];
    expect(againstBaseline(rows)).toEqual(rows);
  });
});

describe("measuring an opened row's charts like its row", () => {
  it("rebases a comparison on the baseline", () => {
    const fuel = {
      amount: 0,
      costPence: 0,
      carbonKg: 0,
      monthlyCarbonKg: [],
      monthlyCostPence: [],
    };
    const totals = (cost: number, carbon: number) => ({
      electricity: fuel,
      gas: null,
      petrol: null,
      totalCostPence: cost,
      totalCarbonKg: carbon,
    });
    const own = {
      baseline: totals(5000, 900),
      system: totals(3000, 400),
      savingPence: 2000,
      carbonSavedKg: 500,
    };
    expect(rebaseComparison(own, totals(4500, 900))).toEqual({
      baseline: totals(4500, 900),
      system: totals(3000, 400),
      savingPence: 1500,
      carbonSavedKg: 500,
    });
  });
});
