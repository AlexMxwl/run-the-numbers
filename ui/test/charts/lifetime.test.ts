import { DEFAULT_LIFETIME_COSTS, lifetimeCosts } from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import { lifetimeRows } from "#src/charts/LifetimeChart.tsx";

describe("lifetime chart rows", () => {
  const costs = lifetimeCosts(
    DEFAULT_LIFETIME_COSTS,
    { solar: true, battery: false, heatPump: true, ev: false },
    100_000,
  );
  const rows = lifetimeRows(costs.breakdown);

  it("leaves out lines with no money in them", () => {
    expect(rows.map((row) => row.item)).not.toContain("Battery");
    expect(rows.map((row) => row.item)).toContain("Heat pump grant");
  });

  it("puts spending right of zero and savings left of it", () => {
    for (const row of rows) {
      expect(row.spent).toBeGreaterThanOrEqual(0);
      expect(row.saved).toBeLessThanOrEqual(0);
    }
    const net = rows.reduce((sum, row) => sum - row.spent - row.saved, 0);
    expect(net).toBeCloseTo(costs.netSavingPounds, 6);
  });
});
