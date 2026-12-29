import { DEFAULT_REQUEST, type TariffKind, defaultHousehold, BUNDLED_DEFAULTS } from "@rtn/api";
import { type Accounts, deviceCombinations } from "@rtn/domain";
import { ScenarioRunner } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { type CarbonRow, carbonByMonth, costByMonth, energyByMonth } from "#src/charts/monthly.ts";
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
const carbonOf = (row: CarbonRow) =>
  sum(Object.values(row).filter((value) => typeof value === "number"));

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

  it("draws use beside solar and imports, with exports below zero", () => {
    let sold = 0;
    for (const accounts of ACCOUNTS) {
      const rows = energyByMonth(accounts);
      const yearly = { use: 0, supplied: 0, batteryExported: 0 };
      rows.forEach((row, monthIndex) => {
        const month = accounts.monthly[monthIndex]!;
        const use = row.applianceLoad + row.heating + row.hotWater + row.ev;
        expect(row.gridImport).toBe(month.gridImportKWh);
        expect(row.solarExported).toBeLessThanOrEqual(1e-9);
        expect(row.batteryExported).toBeLessThanOrEqual(0);
        expect(row.solarExported + row.batteryExported).toBeCloseTo(
          -month.gridExportKWh,
          TOLERANCE_DIGITS,
        );
        expect(row.solarUsed).toBeGreaterThanOrEqual(-1e-6);
        // Without solar, nothing is supplied from it.
        if (month.solarKWh === 0) expect(row.solarUsed).toBeCloseTo(0, 6);
        // Self-sufficiency is the share of use that did not come from the grid.
        expect(row.selfSufficiency!).toBeCloseTo(
          Math.max(0, 1 - month.gridImportKWh / use),
          TOLERANCE_DIGITS,
        );
        yearly.use += use;
        yearly.supplied += row.solarUsed + row.gridImport;
        yearly.batteryExported -= row.batteryExported;
      });
      sold += yearly.batteryExported;
      // Over a year, what the home was supplied with covers its use and what the battery sold. The rest was lost.
      expect(yearly.supplied).toBeGreaterThan(yearly.use + yearly.batteryExported - 0.01);
    }
    expect(sold).toBeGreaterThan(0);
  });

  it("splits electricity import and export into price bands that add up to them", () => {
    for (const side of ["import", "export"] as const) {
      const bandsOf = (accounts: Accounts) =>
        side === "import" ? accounts.importBands : accounts.exportBands;
      const banded = ACCOUNTS.filter((accounts) => bandsOf(accounts).length > 0);
      expect(banded.length).toBeGreaterThan(0);
      expect(banded.length).toBeLessThan(ACCOUNTS.length);
      for (const accounts of banded) {
        for (const row of costByMonth(accounts)) {
          const parts = bandsOf(accounts).map((_, index) => row[`${side}${index}`]!);
          expect(sum(parts)).toBeCloseTo(
            side === "import" ? row.importCost : row.exportCredit,
            TOLERANCE_DIGITS,
          );
        }
      }
    }
  });

  it("adds up to the year's carbon", () => {
    for (const accounts of ACCOUNTS) {
      const yearly = sum(carbonByMonth(accounts).map(carbonOf));
      expect(yearly).toBeCloseTo(accounts.annual.carbonKg, TOLERANCE_DIGITS);
    }
  });

  it("gives heating and the EV the carbon of what each imports, and nothing without one", () => {
    for (const accounts of ACCOUNTS) {
      const { annual } = accounts;
      carbonByMonth(accounts).forEach((row, monthIndex) => {
        const totals = accounts.monthly[monthIndex]!;
        expect(row.electricityHeating).toBe(totals.heatImportCarbonKg);
        expect(row.electricityTransport).toBe(totals.evImportCarbonKg);
        expect(row.electricityAppliances).toBeGreaterThanOrEqual(-1e-6);
        if (annual.heatingKWh === 0) expect(row.electricityHeating).toBe(0);
        if (annual.evKWh === 0) expect(row.electricityTransport).toBe(0);
      });
    }
  });
});

describe("monthly costs for a home that still burns gas", () => {
  const inputs = defaultInputs(BUNDLED_DEFAULTS);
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

  it("splits gas's carbon between the boiler and the hob, and counts every fuel", () => {
    const { gasKgPerKWh } = inputs.fossil.carbon;
    const carbon = carbonByMonth(result.accounts, home);
    carbon.forEach((row, month) => {
      const boilerKWh = home.gas!.monthlyBoilerKWh[month]!;
      const cookingKWh = home.gas!.monthlyAmount[month]! - boilerKWh;
      expect(cookingKWh).toBeGreaterThan(0);
      expect(row.gasHeating).toBeCloseTo(boilerKWh * gasKgPerKWh, TOLERANCE_DIGITS);
      expect(row.gasCooking).toBeCloseTo(cookingKWh * gasKgPerKWh, TOLERANCE_DIGITS);
    });
    expect(sum(carbon.map(carbonOf))).toBeCloseTo(home.totalCarbonKg, TOLERANCE_DIGITS);
  });

  it("counts petrol's carbon apart from the EV's electricity", () => {
    const petrol = result.comparison!.baseline;
    expect(petrol.petrol).not.toBeNull();
    carbonByMonth(result.accounts, petrol).forEach((row, month) => {
      expect(row.petrolTransport).toBe(petrol.petrol!.monthlyCarbonKg[month]!);
      expect(row.electricityTransport).toBe(result.accounts.monthly[month]!.evImportCarbonKg);
    });
  });
});
