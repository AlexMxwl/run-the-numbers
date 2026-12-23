import { DEFAULT_REQUEST, type TariffKind } from "@rtn/api";
import { type Accounts, defaultHousehold, deviceCombinations, selfSuppliedKWh } from "@rtn/domain";
import { ScenarioRunner } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { carbonByMonth, costByMonth, energyByMonth } from "#src/charts/monthly.ts";
import { penceToPounds } from "#src/format.ts";
import { defaultInputs, toScenario } from "#src/inputs/inputs.ts";

const TARIFFS: TariffKind[] = ["flat", "heat-pump", "dynamic"];
const TOLERANCE_DIGITS = 6;

/** Accounts from a spread of real runs: every device combination on every tariff. */
function accountsToCheck(): Accounts[] {
  const runner = new ScenarioRunner(() => performance.now());
  return TARIFFS.flatMap((tariff) =>
    deviceCombinations().map(
      (devices, index) =>
        runner.run({
          id: String(index),
          household: defaultHousehold(devices),
          strategy: index % 2 === 0 ? "self-consumption" : "time-of-use",
          conditions: { ...DEFAULT_REQUEST, tariff },
          synthetic: { seed: 3 },
        }).result.accounts,
    ),
  );
}

const ACCOUNTS = accountsToCheck();
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

describe("monthly chart rows", () => {
  it("has one row per month, starting in January", () => {
    for (const accounts of ACCOUNTS) {
      for (const rows of [
        costByMonth(accounts),
        energyByMonth(accounts),
        carbonByMonth(accounts),
      ]) {
        expect(rows.map((row) => row.month)[0]).toBe("Jan");
        expect(rows).toHaveLength(12);
      }
    }
  });

  it("draws a net cost that is the sum of the bars, with export credit below zero", () => {
    for (const accounts of ACCOUNTS) {
      for (const row of costByMonth(accounts)) {
        expect(row.exportCredit).toBeLessThanOrEqual(0);
        expect(
          row.importCost + row.standingCharge + row.gas + row.petrol + row.exportCredit,
        ).toBeCloseTo(row.netCost, TOLERANCE_DIGITS);
      }
      const yearly = sum(costByMonth(accounts).map((row) => row.netCost));
      expect(yearly).toBeCloseTo(penceToPounds(accounts.annual.netCostPence), TOLERANCE_DIGITS);
    }
  });

  it("counts solar used at home step by step, never more than the use imports left, and exports as exported", () => {
    for (const accounts of ACCOUNTS) {
      energyByMonth(accounts).forEach((row, monthIndex) => {
        const month = accounts.monthly[monthIndex]!;
        const use =
          month.applianceLoadKWh +
          month.heatingKWh +
          month.hotWaterKWh +
          month.legionellaKWh +
          month.evKWh;
        expect(row.solarSelfUsed).toBeCloseTo(selfSuppliedKWh(month), TOLERANCE_DIGITS);
        expect(row.solarSelfUsed).toBeLessThanOrEqual(
          Math.max(0, use - month.gridImportKWh) + 1e-3,
        );
        expect(row.solarExported).toBeCloseTo(month.gridExportKWh, TOLERANCE_DIGITS);
        // Self-sufficiency is the share of use that came from solar rather than the grid.
        expect(row.selfSufficiency).not.toBeNull();
        expect(row.selfSufficiency!).toBeCloseTo(row.solarSelfUsed / use, TOLERANCE_DIGITS);
        expect(row.selfSufficiency!).toBeGreaterThanOrEqual(0);
        expect(row.selfSufficiency!).toBeLessThanOrEqual(1);
        // Without solar, nothing is supplied from it.
        if (month.solarKWh === 0) expect(row.solarSelfUsed).toBeCloseTo(0, 4);
      });
    }
  });

  it("adds up to the year's carbon", () => {
    for (const accounts of ACCOUNTS) {
      const yearly = sum(carbonByMonth(accounts).map((row) => row.electricity));
      expect(yearly).toBeCloseTo(accounts.annual.carbonKg, TOLERANCE_DIGITS);
    }
  });
});

describe("monthly costs for a home that still burns gas", () => {
  const inputs = defaultInputs();
  const result = new ScenarioRunner(() => performance.now()).run(
    toScenario(
      {
        ...inputs,
        devices: { ...inputs.devices, heatPump: false },
        // Kept, so there is a gas standing charge to show.
        fossil: {
          ...inputs.fossil,
          prices: { ...inputs.fossil.prices, scrapGasStandingCharge: false },
        },
      },
      "gas",
    ),
  ).result;
  const home = result.comparison!.system;
  const rows = costByMonth(result.accounts, home);

  it("puts gas's standing charge with the electricity's, and leaves Gas as the gas burned", () => {
    const gas = home.gas!;
    rows.forEach((row, month) => {
      const gasStanding = penceToPounds(gas.monthlyStandingChargePence[month]!);
      expect(gasStanding).toBeGreaterThan(0);
      expect(row.standingCharge).toBeCloseTo(
        penceToPounds(result.accounts.monthly[month]!.standingChargePence) + gasStanding,
        TOLERANCE_DIGITS,
      );
      expect(row.gas).toBeCloseTo(
        penceToPounds(gas.monthlyCostPence[month]!) - gasStanding,
        TOLERANCE_DIGITS,
      );
      expect(
        row.importCost + row.standingCharge + row.gas + row.petrol + row.exportCredit,
      ).toBeCloseTo(row.netCost, TOLERANCE_DIGITS);
    });
    expect(sum(rows.map((row) => row.netCost))).toBeCloseTo(
      penceToPounds(home.totalCostPence),
      TOLERANCE_DIGITS,
    );
  });
});
