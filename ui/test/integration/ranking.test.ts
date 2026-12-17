import { WEEKDAYS_PER_YEAR } from "@rtn/domain";
import { ScenarioRunner } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { defaultInputs } from "#src/inputs/inputs.ts";
import { RANKED_STRATEGIES, inputsFor, rankingBatch } from "#src/ranking/permutations.ts";
import {
  type LoadParts,
  type RankedRow,
  againstBaseline,
  bestPerDeviceSet,
  isBaseline,
  toRow,
  withEndUse,
  withFuelPrices,
} from "#src/ranking/ranking.ts";
import { averageYears } from "#src/ranking/years.ts";
import { toScenario } from "#src/inputs/inputs.ts";

describe("ranking every setup for the default household", () => {
  const runner = new ScenarioRunner(() => performance.now());
  // One year of weather, so each setup is one run and one row.
  const batch = rankingBatch({ ...defaultInputs(), weatherYears: 1 });
  const inputs = defaultInputs();
  const drivingKWh = inputs.ev.weekdayKm * WEEKDAYS_PER_YEAR * inputs.ev.kWhPerKm;
  const rows = withEndUse(
    batch.map(({ variant, scenario }) => toRow(variant, runner.run(scenario).result)),
    drivingKWh,
  );
  const row = (id: string) => rows.find((candidate) => candidate.variant.id === id)!;

  it("runs every setup to a finite result", () => {
    for (const row of rows) {
      expect(Number.isFinite(row.totalCostPence)).toBe(true);
      expect(Number.isFinite(row.totalCarbonKg)).toBe(true);
    }
  });

  it("splits each total into home and driving", () => {
    for (const row of againstBaseline(rows)) {
      const sum = (parts: { home: number; transport: number }) => parts.home + parts.transport;
      expect(sum(row.costParts)).toBeCloseTo(row.totalCostPence, 6);
      expect(sum(row.carbonParts)).toBeCloseTo(row.totalCarbonKg, 6);
      expect(sum(row.savingParts)).toBeCloseTo(row.savingPence, 6);
      expect(sum(row.carbonSavedParts)).toBeCloseTo(row.carbonSavedKg, 6);
      expect(sum(row.gridImportParts)).toBeCloseTo(row.gridImportKWh, 6);
      expect(sum(row.gridExportParts)).toBeCloseTo(row.gridExportKWh, 6);
      const loads = (parts: LoadParts) => parts.appliances + parts.heating + parts.transport;
      expect(loads(row.selfConsumedParts)).toBeCloseTo(row.selfConsumedKWh, 6);
      expect(loads(row.consumptionParts)).toBeCloseTo(row.consumptionKWh, 6);
      expect(row.gridExportParts.transport).toBe(0);
      expect(row.costParts.transport).toBeGreaterThan(0);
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
            toScenario({ ...inputsFor(defaultInputs(), variant), strategy }, `${variant.id}-check`),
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
            toScenario({ ...inputsFor(defaultInputs(), variant), strategy }, `${variant.id}-check`),
          ).result.accounts.annual,
      );
      expect(second).toEqual(first);
    }
  });

  it("counts solar used as it is made exactly as imports do", () => {
    // With no battery, a step's solar meets its load and imports make up the rest.
    for (const each of rows.filter((r) => !r.variant.deviceSet.devices.battery)) {
      expect(each.selfConsumedKWh).toBeCloseTo(each.consumptionKWh - each.gridImportKWh, 3);
    }
  });

  it("counts a battery's stored solar as the home's own, however it is wired", () => {
    const share = (each: RankedRow) =>
      each.endUse!.electricity.selfSuppliedKWh / each.endUse!.electricity.usedKWh;
    const ac = row("solar+ac-battery|flat|self-consumption");
    const dc = row("solar+dc-battery|flat|self-consumption");
    const solarOnly = row("solar|flat|none");
    expect(share(dc)).toBeGreaterThan(share(solarOnly) + 0.2);
    expect(share(ac)).toBeGreaterThan(share(solarOnly) + 0.2);
    // Charged from solar alone, the battery gives back about what the imports say, less what it held at the start.
    for (const each of [ac, dc]) {
      const fromImports = each.consumptionKWh - each.gridImportKWh;
      expect(each.selfConsumedKWh).toBeLessThanOrEqual(fromImports + 1e-3);
      expect(each.selfConsumedKWh).toBeGreaterThan(fromImports * 0.97);
    }
  });

  it("counts none of a battery filled from the grid as the home's own", () => {
    for (const each of rows.filter((r) => r.variant.deviceSet.key.startsWith("ac-battery"))) {
      if (each.variant.deviceSet.devices.solar) continue;
      expect(each.selfConsumedKWh).toBe(0);
      expect(each.selfSufficiency).toBe(0);
    }
  });

  it("counts gas, petrol and a heat pump on grid power as none of the home's own", () => {
    const baseline = rows.find(isBaseline)!;
    expect(baseline.selfSufficiency).toBe(0);
    for (const each of rows) {
      const { heatPump, ev, solar } = each.variant.deviceSet.devices;
      if (!heatPump || !solar) expect(each.endUse!.heating.selfSuppliedKWh).toBe(0);
      if (!ev || !solar) expect(each.endUse!.transport!.selfSuppliedKWh).toBe(0);
    }
  });

  it("gives a heat pump's heat the share of the electricity that drove it", () => {
    const each = row("solar/heat-pump|flat|self-consumption");
    const heat = each.endUse!.heating;
    expect(heat.selfSuppliedKWh).toBeGreaterThan(0);
    // Step by step, heat delivered in sunny steps counts as the home's own: about the share of
    // the heat pump's electricity, but weighted by heat, so steps with a higher COP count for more.
    const heatShare = heat.selfSuppliedKWh / heat.usedKWh;
    const electricShare = each.selfConsumedParts.heating / each.consumptionParts.heating;
    expect(heatShare).toBeCloseTo(electricShare, 1);
  });

  it("measures every setup of the home on the same energy, driving the same whichever car does it", () => {
    const baseline = rows.find(isBaseline)!.endUse!;
    for (const each of rows) {
      expect(each.endUse!.transport!.usedKWh).toBe(drivingKWh);
      expect(each.endUse!.heating.usedKWh).toBe(baseline.heating.usedKWh);
      expect(each.endUse!.total.usedKWh).toBeCloseTo(baseline.total.usedKWh, 6);
    }
  });

  it("never scores self-sufficiency outside 0 to 100%", () => {
    for (const each of rows) {
      for (const use of [each.endUse!.electricity, each.endUse!.heating, each.endUse!.total]) {
        expect(use.selfSuppliedKWh).toBeGreaterThanOrEqual(0);
        expect(use.selfSuppliedKWh).toBeLessThanOrEqual(use.usedKWh + 1e-6);
      }
      expect(each.selfSufficiency!).toBeGreaterThanOrEqual(0);
      expect(each.selfSufficiency!).toBeLessThanOrEqual(1);
    }
  });

  it("leaves driving out of self-sufficiency when no EV is on offer", () => {
    const [each] = withEndUse([row("solar|flat|none")], null);
    expect(each!.endUse!.transport).toBeNull();
    expect(each!.endUse!.total.usedKWh).toBeCloseTo(
      each!.endUse!.electricity.usedKWh + each!.endUse!.heating.usedKWh,
      6,
    );
  });

  it("picks one best variant for each of the 20 device sets", () => {
    expect(bestPerDeviceSet(rows, "cost")).toHaveLength(20);
    expect(bestPerDeviceSet(rows, "carbon")).toHaveLength(20);
  });

  it("prices gas and petrol again without a run, as a run at those prices would", () => {
    const inputs = { ...defaultInputs(), weatherYears: 1 };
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
    const inputs = { ...defaultInputs(), weatherYears: 1 };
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
