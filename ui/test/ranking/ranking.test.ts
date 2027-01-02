import { describe, expect, it } from "vite-plus/test";
import { type Variant, variants } from "#src/ranking/permutations.ts";
import {
  type RankedRow,
  againstBaseline,
  weatherRange,
  withLifetimeCosts,
  isBaseline,
  bestPerDeviceSet,
  foldRows,
  rebaseComparison,
  sortRows,
  withLifecycleCarbon,
} from "#src/ranking/ranking.ts";
import { BUNDLED_DEFAULTS } from "@rtn/api";

function row(
  variant: Variant,
  cost: number,
  carbon: number,
  intensity: number | null = 100,
  yearlyCostPence: readonly number[] = [cost],
) {
  return {
    variant,
    totalCostPence: cost,
    costParts: { electricity: cost, heating: 0, transport: 0 },
    savingPence: 1000 - cost,
    savingParts: { electricity: 1000 - cost, heating: 0, transport: 0 },
    totalCarbonKg: carbon,
    carbonParts: { electricity: carbon, heating: 0, transport: 0 },
    carbonSavedKg: 500 - carbon,
    carbonSavedParts: { electricity: 500 - carbon, heating: 0, transport: 0 },
    gridCarbonKg: carbon / 2,
    baselineGridCarbonKg: 250,
    electricityCostPence: cost,
    gridImportKWh: 1,
    gridImportParts: { electricity: 1, heating: 0, transport: 0 },
    gridIntensityGPerKWh: intensity,
    gridExportKWh: 0,
    gridExportParts: { electricity: 0, heating: 0, transport: 0 },
    selfConsumedKWh: 0,
    selfConsumedParts: { electricity: 0, heating: 0, transport: 0 },
    consumptionKWh: 1,
    consumptionParts: { electricity: 1, heating: 0, transport: 0 },
    solarParts: { appliances: 0, heating: 0, transport: 0 },
    heatDeliveredKWh: 0,
    heatSelfSuppliedKWh: 0,
    endUse: null,
    selfSufficiency: 0,
    lifetime: null,
    lifecycle: null,
    yearlyCostPence,
    yearlySavingPence: yearlyCostPence.map((year) => 1000 - year),
    lifetimeRange: null,
  } satisfies RankedRow;
}

const [a, b, c] = variants().filter((variant) => variant.deviceSet.key === "solar+ac-battery");

describe("folding the list", () => {
  const setups = variants().filter((variant) => variant.deviceSet.key !== "none");
  const today = variants().find((variant) => variant.deviceSet.key === "none")!;
  const sorted = [...setups.slice(0, 5), today, ...setups.slice(5, 7)].map((v) => row(v, 1, 1));
  const ranks = (open: readonly string[], count = 2) =>
    foldRows(sorted, count, (id) => open.includes(id)).map(({ rank, afterGap }) =>
      afterGap ? `gap ${rank}` : `${rank}`,
    );

  it("keeps the best few and the baseline", () => {
    expect(ranks([])).toEqual(["1", "2", "gap 6"]);
  });

  it("keeps an open setup at its own rank, however low", () => {
    expect(ranks([setups[3]!.id])).toEqual(["1", "2", "gap 4", "gap 6"]);
    expect(ranks([setups[2]!.id, setups[5]!.id])).toEqual(["1", "2", "3", "gap 6", "7"]);
  });

  it("lists every row, with no gaps, when nothing is cut", () => {
    expect(ranks([], sorted.length)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
  });
});

describe("sorting", () => {
  const rows = [row(a!, 300, 10), row(b!, 100, 30, null), row(c!, 200, 20)];

  it("sorts by cost either way", () => {
    const cheapest = sortRows(rows, { key: "totalCostPence", direction: "ascending" });
    expect(cheapest.map((r) => r.totalCostPence)).toEqual([100, 200, 300]);
    const mostExpensive = sortRows(rows, { key: "totalCostPence", direction: "descending" });
    expect(mostExpensive.map((r) => r.totalCostPence)).toEqual([300, 200, 100]);
  });

  it("puts missing values last in both directions", () => {
    for (const direction of ["ascending", "descending"] as const) {
      const sorted = sortRows(rows, { key: "gridIntensityGPerKWh", direction });
      expect(sorted.at(-1)!.gridIntensityGPerKWh).toBeNull();
    }
  });

  it("sorts setups that do not pay back as the slowest, not as missing", () => {
    const withPayback = (r: RankedRow, paybackYears: number | null, savingPence: number) =>
      ({
        ...r,
        savingPence,
        lifetime: {
          upfrontPounds: 0,
          netUpfrontPounds: 0,
          paybackYears,
          netSavingPounds: 0,
          breakdown: {},
          yearlyBreakdown: [],
          yearlyPositionPounds: [],
        } as unknown as RankedRow["lifetime"],
      }) satisfies RankedRow;
    const label = (r: RankedRow) =>
      r.lifetime === null
        ? "missing"
        : (r.lifetime.paybackYears ?? (r.savingPence > 0 ? "over" : "never"));
    const paybackRows = [
      withPayback(rows[0]!, null, 50),
      withPayback(rows[1]!, 7, 500),
      { ...rows[2]!, lifetime: null },
      withPayback(rows[0]!, null, -50),
      withPayback(rows[2]!, 12, 200),
    ];
    const slowest = sortRows(paybackRows, { key: "paybackYears", direction: "descending" });
    expect(slowest.map(label)).toEqual(["never", "over", 12, 7, "missing"]);
    const fastest = sortRows(paybackRows, { key: "paybackYears", direction: "ascending" });
    expect(fastest.map(label)).toEqual([7, 12, "over", "never", "missing"]);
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
      monthlyAmount: [],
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

describe("lifecycle carbon", () => {
  const sizes = { solarKWp: 4, batteryKWh: 10, evBatteryKWh: 60 };
  const baselineVariant = variants().find(
    (variant) => variant.deviceSet.key === "none" && variant.tariff === "flat",
  )!;

  it("measures each row against the baseline's yearly carbon", () => {
    const rows = againstBaseline([row(baselineVariant, 1000, 500), row(a!, 300, 300)]);
    const [baseline, solar] = withLifecycleCarbon(
      rows,
      BUNDLED_DEFAULTS.embodiedCarbon,
      BUNDLED_DEFAULTS.lifetimeCosts,
      sizes,
      false,
      [1],
    );
    expect(baseline!.lifecycle!.reductionKg).toBeCloseTo(0);
    expect(baseline!.lifecycle!.upfrontKg).toBe(0);
    expect(solar!.lifecycle!.baselineLifetimeKg).toBeCloseTo(baseline!.lifecycle!.lifetimeKg);
    // Solar and a 10 kWh battery, on day one.
    expect(solar!.lifecycle!.upfrontKg).toBe(
      4 * BUNDLED_DEFAULTS.embodiedCarbon.solarKgPerKWp +
        10 * BUNDLED_DEFAULTS.embodiedCarbon.batteryKgPerKWh,
    );
  });

  it("sorts by lifetime reduction, best first", () => {
    const rows = withLifecycleCarbon(
      againstBaseline([row(baselineVariant, 1000, 2000), row(a!, 300, 1500), row(b!, 300, 1000)]),
      BUNDLED_DEFAULTS.embodiedCarbon,
      BUNDLED_DEFAULTS.lifetimeCosts,
      sizes,
      false,
      [1],
    );
    const most = sortRows(rows, { key: "lifetimeReductionKg", direction: "descending" });
    expect(most[0]!.totalCarbonKg).toBe(1000);
  });
});

describe("the best and worst years of weather", () => {
  const baseline = variants().find(
    (variant) => variant.deviceSet.key === "none" && variant.tariff === "flat",
  )!;

  it("measures each year's saving against the baseline in the same weather", () => {
    const rows = [row(baseline, 400, 50, 100, [300, 500]), row(a!, 250, 20, 100, [200, 300])];
    const [, setup] = againstBaseline(rows);
    expect(setup!.yearlySavingPence).toEqual([100, 200]);
    expect(setup!.savingPence).toBe(150);
  });

  it("gives no range with one year", () => {
    expect(weatherRange([100])).toBeNull();
    expect(weatherRange([300, 100, 200])).toEqual({ lowest: 100, highest: 300 });
  });

  it("pays back sooner in the best year than on average, and later in the worst", () => {
    const params = { ...BUNDLED_DEFAULTS.lifetimeCosts, periodYears: 40 };
    const [, setup] = withLifetimeCosts(
      againstBaseline([
        row(baseline, 400000, 50, 100, [380000, 420000]),
        row(a!, 100000, 20, 100, [90000, 110000]),
      ]),
      params,
      10,
    );
    const { best, worst } = setup!.lifetimeRange!;
    const average = setup!.lifetime!.paybackYears!;
    expect(best.paybackYears!).toBeLessThan(average);
    expect(worst.paybackYears!).toBeGreaterThan(average);
  });

  it("has no lifetime range with one year", () => {
    const [only] = withLifetimeCosts([row(a!, 300, 20)], BUNDLED_DEFAULTS.lifetimeCosts, 10);
    expect(only!.lifetimeRange).toBeNull();
  });
});
