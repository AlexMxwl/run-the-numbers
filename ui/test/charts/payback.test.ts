import {
  DEFAULT_EMBODIED_CARBON,
  DEFAULT_LIFETIME_COSTS,
  lifecycleCarbon,
  lifetimeCosts,
} from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import { carbonPaybackRows, paybackRows } from "#src/charts/PaybackChart.tsx";

describe("payback chart rows", () => {
  const costs = lifetimeCosts(
    DEFAULT_LIFETIME_COSTS,
    { solar: true, battery: true, heatPump: true, ev: true },
    250_000,
  );
  const rows = paybackRows(costs);

  it("has day one and then a row for each year", () => {
    expect(rows).toHaveLength(DEFAULT_LIFETIME_COSTS.periodYears + 1);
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

describe("carbon payback chart rows", () => {
  const carbon = lifecycleCarbon(
    DEFAULT_EMBODIED_CARBON,
    DEFAULT_LIFETIME_COSTS,
    { solar: true, battery: true, heatPump: true, ev: true },
    { solarKWp: 4, batteryKWh: 10, evBatteryKWh: 60 },
    1_000,
    4_500,
  );
  const rows = carbonPaybackRows(carbon);

  it("moves the reduction by each year's carbon saved less its carbon emitted", () => {
    expect(rows).toHaveLength(DEFAULT_LIFETIME_COSTS.periodYears + 1);
    rows.forEach((row, index) => {
      const before = index === 0 ? 0 : rows[index - 1]!.balance;
      expect(before + row.savings + row.outgoings).toBeCloseTo(row.balance, 6);
    });
    expect(rows.at(-1)!.balance).toBeCloseTo(carbon.reductionKg, 6);
  });

  it("names the devices made on day one and the carbon saved in use after", () => {
    expect(rows[0]!.spent.map((item) => item.label)).toEqual(
      expect.arrayContaining([
        "EV, extra over a petrol car",
        "Solar panels",
        "Heat pump",
        "Battery",
      ]),
    );
    expect(rows[1]!.saved.map((item) => item.label)).toContain("Saved in use");
  });
});
