import { ScenarioRunner } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { type CarbonRow, carbonByMonth } from "#src/charts/monthly.ts";
import { defaultInputs } from "#src/inputs/inputs.ts";
import { RANKED_STRATEGIES, inputsFor, rankingBatch } from "#src/ranking/permutations.ts";
import {
  type Parts,
  againstBaseline,
  bestPerDeviceSet,
  isBaseline,
  toRow,
  withFuelPrices,
} from "#src/ranking/ranking.ts";
import { averageYears } from "#src/ranking/years.ts";
import { toScenario } from "#src/inputs/inputs.ts";
import { BUNDLED_DEFAULTS } from "@rtn/api";

describe("ranking every setup for the default household", () => {
  const runner = new ScenarioRunner(() => performance.now());
  // One year of weather, so each setup is one run and one row.
  const batch = rankingBatch({ ...defaultInputs(BUNDLED_DEFAULTS), weatherYears: 1 });
  const results = batch.map(({ scenario }) => runner.run(scenario).result);
  const rows = batch.map(({ variant }, index) => toRow(variant, results[index]!));

  it("runs every setup to a finite result", () => {
    for (const row of rows) {
      expect(Number.isFinite(row.totalCostPence)).toBe(true);
      expect(Number.isFinite(row.totalCarbonKg)).toBe(true);
    }
  });

  it("splits each total into electricity, heating and transport", () => {
    for (const row of againstBaseline(rows)) {
      const sum = (parts: Parts) => parts.electricity + parts.heating + parts.transport;
      expect(sum(row.costParts)).toBeCloseTo(row.totalCostPence, 6);
      expect(sum(row.carbonParts)).toBeCloseTo(row.totalCarbonKg, 6);
      expect(sum(row.savingParts)).toBeCloseTo(row.savingPence, 6);
      expect(sum(row.carbonSavedParts)).toBeCloseTo(row.carbonSavedKg, 6);
      expect(sum(row.gridImportParts)).toBeCloseTo(row.gridImportKWh, 6);
      expect(sum(row.gridExportParts)).toBeCloseTo(row.gridExportKWh, 6);
      expect(sum(row.selfConsumedParts)).toBeCloseTo(row.selfConsumedKWh, 6);
      expect(sum(row.consumptionParts)).toBeCloseTo(row.consumptionKWh, 6);
      expect(row.gridExportParts.electricity).toBe(row.gridExportKWh);
      expect(row.costParts.heating).toBeGreaterThan(0);
      for (const parts of [row.gridImportParts, row.selfConsumedParts, row.consumptionParts]) {
        // Half-hours are kept in 32 bits, so a part that is nothing can round to just below it.
        expect(Math.min(...Object.values(parts))).toBeGreaterThanOrEqual(-1e-3);
      }
      expect(row.costParts.transport).toBeGreaterThan(0);
    }
  });

  it("gives driving what the EV imports, so the months charted add up to the table", () => {
    rows.forEach((row, index) => {
      const { accounts, comparison } = results[index]!;
      const months = carbonByMonth(accounts, comparison!.system);
      const total = (...keys: Exclude<keyof CarbonRow, "month">[]) =>
        months.reduce((sum, month) => sum + keys.reduce((part, key) => part + month[key], 0), 0);
      const { electricity, heating, transport } = row.carbonParts;
      expect(electricity).toBeCloseTo(total("electricityAppliances"), 6);
      expect(heating).toBeCloseTo(total("electricityHeating", "gasHeating", "gasCooking"), 6);
      expect(transport).toBeCloseTo(total("electricityTransport", "petrolTransport"), 6);
      const petrolPence = comparison!.system.petrol?.costPence ?? 0;
      expect(row.costParts.transport).toBeCloseTo(
        petrolPence + accounts.annual.evImportCostPence,
        6,
      );
      expect(row.gridImportParts.transport).toBeCloseTo(accounts.annual.evImportKWh, 6);
    });
  });

  it("gives heating every kind of gas, and what the heat pump and immersion heater import", () => {
    rows.forEach((row, index) => {
      const { accounts, comparison } = results[index]!;
      const { annual } = accounts;
      const { gas } = comparison!.system;
      expect(row.costParts.heating).toBeCloseTo(
        (gas?.costPence ?? 0) + annual.heatImportCostPence,
        6,
      );
      expect(row.carbonParts.heating).toBeCloseTo(
        (gas?.carbonKg ?? 0) + annual.heatImportCarbonKg,
        6,
      );
      expect(annual.heatImportKWh > 0).toBe(row.variant.deviceSet.devices.heatPump);
    });
  });

  it("leaves lights, appliances and the standing charge as electricity, with no solar or battery", () => {
    const plain = rows.flatMap((row, index) =>
      row.variant.deviceSet.power === "none" && row.variant.tariff === "flat"
        ? [{ row, annual: results[index]!.accounts.annual }]
        : [],
    );
    expect(plain.some(({ row }) => row.variant.deviceSet.devices.heatPump)).toBe(true);
    for (const { row, annual } of plain) {
      const pencePerKWh = annual.importCostPence / annual.gridImportKWh;
      expect(row.costParts.electricity / 100).toBeCloseTo(
        (annual.applianceLoadKWh * pencePerKWh + annual.standingChargePence) / 100,
        2,
      );
    }
  });

  it("charges an EV on the EV tariff close to its cheap rate, not the home's average", () => {
    const at = rows.findIndex(
      ({ variant }) =>
        variant.deviceSet.key === "none/ev" &&
        variant.tariff === "ev" &&
        variant.strategy === "time-of-use",
    );
    const { annual } = results[at]!.accounts;
    const average = annual.importCostPence / annual.gridImportKWh;
    expect(annual.evImportCostPence / annual.evImportKWh).toBeLessThan(average * 0.8);
  });

  it("splits the EV's own electricity between imports and self-consumption", () => {
    const solarAndEv = rows.filter((r) => r.variant.deviceSet.key === "solar/ev");
    expect(solarAndEv.length).toBeGreaterThan(0);
    for (const row of solarAndEv) {
      expect(row.selfConsumedParts.transport).toBeGreaterThan(0);
      expect(row.gridImportParts.transport + row.selfConsumedParts.transport).toBeCloseTo(
        row.consumptionParts.transport,
        3,
      );
    }
  });

  it("finds no saving for today's home on its own tariff, which is the baseline itself", () => {
    for (const row of rows.filter((r) => r.variant.deviceSet.key === "none")) {
      expect(row.savingPence).toBeCloseTo(0, 6);
      expect(row.carbonSavedKg).toBeCloseTo(0, 6);
    }
  });

  it("measures savings from the baseline, which saves nothing against itself", () => {
    const measured = againstBaseline(rows);
    const baseline = measured.filter(isBaseline);
    expect(baseline).toHaveLength(1);
    expect(baseline[0]!.savingPence).toBe(0);
    expect(baseline[0]!.carbonSavedKg).toBe(0);
  });

  it("is right to run a set with nothing to schedule once: both strategies give the same year", () => {
    for (const { variant } of batch.filter(({ variant }) => variant.strategy === null)) {
      const [first, second] = RANKED_STRATEGIES.map(
        (strategy) =>
          runner.run(
            toScenario(
              { ...inputsFor(defaultInputs(BUNDLED_DEFAULTS), variant), strategy },
              `${variant.id}-check`,
            ),
          ).result.accounts.annual,
      );
      expect(second).toEqual(first);
    }
  });

  it("is right to leave out time of use with solar on the flat tariff and no EV: it repeats self-consumption", () => {
    const pruned = batch.filter(
      ({ variant }) =>
        variant.tariff === "flat" &&
        variant.deviceSet.devices.solar &&
        !variant.deviceSet.devices.ev &&
        variant.strategy !== null,
    );
    expect(pruned.length).toBeGreaterThan(0);
    for (const { variant } of pruned) {
      const [first, second] = RANKED_STRATEGIES.map(
        (strategy) =>
          runner.run(
            toScenario(
              { ...inputsFor(defaultInputs(BUNDLED_DEFAULTS), variant), strategy },
              `${variant.id}-check`,
            ),
          ).result.accounts.annual,
      );
      expect(second).toEqual(first);
    }
  });

  it("scores self-sufficiency from imports, so a DC battery's stored solar counts", () => {
    const row = (id: string) => rows.find((candidate) => candidate.variant.id === id)!;
    const ac = row("solar+ac-battery|flat|self-consumption");
    const dc = row("solar+dc-battery|flat|self-consumption");
    const solarOnly = row("solar|flat|none");
    for (const each of [ac, dc, solarOnly]) {
      expect(each.selfSufficiency).toBeCloseTo(1 - each.gridImportKWh / each.consumptionKWh, 9);
      expect(each.selfConsumedKWh).toBeCloseTo(each.consumptionKWh - each.gridImportKWh, 9);
    }
    // Either battery lifts the score well above solar alone; the one that imports less scores higher.
    expect(dc.selfSufficiency!).toBeGreaterThan(solarOnly.selfSufficiency! + 0.2);
    expect(ac.selfSufficiency!).toBeGreaterThan(solarOnly.selfSufficiency! + 0.2);
    expect(Math.sign(dc.selfSufficiency! - ac.selfSufficiency!)).toBe(
      Math.sign(ac.gridImportKWh - dc.gridImportKWh),
    );
  });

  it("never scores self-sufficiency outside 0 to 100%", () => {
    for (const each of rows) {
      expect(each.selfSufficiency!).toBeGreaterThanOrEqual(0);
      expect(each.selfSufficiency!).toBeLessThanOrEqual(1);
    }
  });

  it("picks one best variant for each of the 20 device sets", () => {
    expect(bestPerDeviceSet(rows, "cost")).toHaveLength(20);
    expect(bestPerDeviceSet(rows, "carbon")).toHaveLength(20);
  });

  it("prices gas and petrol again without a run, as a run at those prices would", () => {
    const inputs = { ...defaultInputs(BUNDLED_DEFAULTS), weatherYears: 1 };
    const prices = {
      ...inputs.fossil.prices,
      gasPencePerKWh: 7,
      gasStandingChargePencePerDay: 35,
      scrapGasStandingCharge: false,
      petrolPencePerLitre: 140,
    };
    const rerun = rankingBatch({ ...inputs, fossil: { ...inputs.fossil, prices } });
    const results = new Map(
      batch.map(({ variant, scenario }) => [
        variant.id,
        averageYears([runner.run(scenario).result]),
      ]),
    );
    const priced = withFuelPrices(againstBaseline(rows), results, prices);
    const expected = againstBaseline(
      rerun.map(({ variant, scenario }) => toRow(variant, runner.run(scenario).result)),
    );
    priced.rows.forEach((row, index) => {
      expect(row.totalCostPence).toBeCloseTo(expected[index]!.totalCostPence, 6);
      expect(row.savingPence).toBeCloseTo(expected[index]!.savingPence, 6);
    });
    // It simulates every setup twice more, which takes about 3 s on a CI runner and over 5 s
    // when the runner is busy, so give it more than the default 5 s.
  }, 20_000);

  describe("ranking without an EV on offer", () => {
    const runner = new ScenarioRunner(() => performance.now());
    const inputs = { ...defaultInputs(BUNDLED_DEFAULTS), weatherYears: 1 };
    const batch = rankingBatch({ ...inputs, devices: { ...inputs.devices, ev: false } });
    const results = batch.map(({ scenario }) => runner.run(scenario).result);

    it("counts no petrol, in any setup or the baseline", () => {
      for (const result of results) {
        expect(result.comparison!.baseline.petrol).toBeNull();
        expect(result.comparison!.system.petrol).toBeNull();
      }
    });

    it("has no driving in any setup's transport share", () => {
      for (const [index, { variant }] of batch.entries()) {
        const row = toRow(variant, results[index]!);
        expect(row.costParts.transport).toBe(0);
        expect(row.carbonParts.transport).toBe(0);
      }
    });
  });
});
