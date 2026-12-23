import { ScenarioRunner } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { defaultInputs } from "#src/inputs/inputs.ts";
import { rankingBatch } from "#src/ranking/permutations.ts";
import { toRow } from "#src/ranking/ranking.ts";
import { byVariant, meanOf } from "#src/ranking/years.ts";
import { BUNDLED_DEFAULTS } from "@rtn/api";

describe("the mean of values with one shape", () => {
  it("averages numbers, arrays and objects entry by entry, and keeps the rest", () => {
    const years = [
      { cost: 100, monthly: [1, 2], gas: null, fuel: { kWh: 10, name: "a" } },
      { cost: 300, monthly: [3, 6], gas: null, fuel: { kWh: 20, name: "a" } },
    ];
    expect(meanOf(years)).toEqual({
      cost: 200,
      monthly: [2, 4],
      gas: null,
      fuel: { kWh: 15, name: "a" },
    });
  });

  it("returns a single value as it is", () => {
    const year = { cost: 1 / 3 };
    expect(meanOf([year])).toBe(year);
  });

  it("refuses to average nothing", () => {
    expect(() => meanOf([])).toThrow();
  });
});

describe("a ranking over several years of weather", () => {
  const runner = new ScenarioRunner(() => performance.now());
  const inputs = {
    ...defaultInputs(BUNDLED_DEFAULTS),
    devices: { solar: true, battery: false, heatPump: false, ev: false },
    weatherYears: 3,
  };
  const batch = rankingBatch(inputs);
  const results = batch.map(({ scenario }) => runner.run(scenario).result);
  const averaged = byVariant(batch, results);

  it("keeps every year's run for each setup, in seed order", () => {
    for (const years of averaged.values()) {
      expect(years.years).toHaveLength(3);
      expect(years.years.map((year) => year.id.split("|year-")[1])).toEqual(["0", "1", "2"]);
    }
  });

  it("gives years of weather that differ", () => {
    const solar = [...averaged.values()].find((years) => years.accounts.annual.solarKWh > 0)!;
    const generation = solar.years.map((year) => year.accounts.annual.solarKWh);
    expect(new Set(generation).size).toBe(3);
  });

  it("shows each setup's average year: every total is the mean of the years'", () => {
    for (const years of averaged.values()) {
      const mean = (pick: (index: number) => number) => (pick(0) + pick(1) + pick(2)) / 3;
      const annual = years.years.map((year) => year.accounts.annual);
      expect(years.accounts.annual.gridImportKWh).toBeCloseTo(
        mean((index) => annual[index]!.gridImportKWh),
        9,
      );
      expect(years.accounts.monthly[0]!.netCostPence).toBeCloseTo(
        mean((index) => years.years[index]!.accounts.monthly[0]!.netCostPence),
        9,
      );
      expect(years.comparison!.system.totalCostPence).toBeCloseTo(
        mean((index) => years.years[index]!.comparison!.system.totalCostPence),
        9,
      );
    }
  });

  it("ranks on the average year", () => {
    for (const { variant, year } of batch) {
      if (year !== 0) continue;
      const years = averaged.get(variant.id)!;
      const row = toRow(variant, years);
      const costs = years.years.map((one) => toRow(variant, one).totalCostPence);
      expect(row.totalCostPence).toBeCloseTo((costs[0]! + costs[1]! + costs[2]!) / 3, 6);
    }
  });

  it("reads exactly as the single run with one year", () => {
    const one = { ...inputs, weatherYears: 1 };
    const oneBatch = rankingBatch(one);
    const oneResults = oneBatch.map(({ scenario }) => runner.run(scenario).result);
    for (const [index, { variant }] of oneBatch.entries()) {
      expect(byVariant(oneBatch, oneResults).get(variant.id)!.accounts).toBe(
        oneResults[index]!.accounts,
      );
    }
  });
});
