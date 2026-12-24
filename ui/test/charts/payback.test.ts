import { lifetimeCosts } from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import { paybackRows } from "#src/charts/PaybackChart.tsx";
import { BUNDLED_DEFAULTS } from "@rtn/api";

describe("payback chart rows", () => {
  const costs = lifetimeCosts(
    BUNDLED_DEFAULTS.lifetimeCosts,
    { solar: true, battery: true, heatPump: true, ev: true },
    10,
    250_000,
  );
  const rows = paybackRows(costs);

  it("has day one and then a row for each year", () => {
    expect(rows).toHaveLength(BUNDLED_DEFAULTS.lifetimeCosts.periodYears + 1);
    expect(rows[0]!.year).toBe("Day one");
    expect(rows[1]!.year).toBe("Year 1");
  });

  it("moves the balance by each year's savings less its outgoings", () => {
    rows.forEach((row, index) => {
      const before = index === 0 ? 0 : rows[index - 1]!.balance;
      expect(before + row.savings + row.outgoings).toBeCloseTo(row.balance, 6);
    });
  });

  it("itemises outgoings and savings, which add up to the bars", () => {
    for (const row of rows) {
      const spent = row.spent.reduce((sum, item) => sum + item.amount, 0);
      const saved = row.saved.reduce((sum, item) => sum + item.amount, 0);
      expect(-spent).toBeCloseTo(row.outgoings, 6);
      expect(saved).toBeCloseTo(row.savings, 6);
    }
    expect(rows[0]!.spent.map((item) => item.label)).toContain("Heat pump");
    expect(rows[0]!.saved.map((item) => item.label)).toContain("Heat pump grant");
    expect(rows[1]!.saved.map((item) => item.label)).toContain("Energy savings");
  });
});
