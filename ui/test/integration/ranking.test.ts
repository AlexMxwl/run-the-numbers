import { ScenarioRunner } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { defaultInputs } from "#src/inputs/inputs.ts";
import { batterySizes } from "#src/inputs/battery-sizes.ts";
import {
  RANKED_STRATEGIES,
  hasBattery,
  inputsFor,
  mostRuns,
  rankingBatch,
  variants,
} from "#src/ranking/permutations.ts";
import {
  againstBaseline,
  bestPerDeviceSet,
  isBaseline,
  toRow,
  withLifetimeFigures,
} from "#src/ranking/ranking.ts";
import { rankInRounds } from "#src/ranking/rounds.ts";
import { sizeCurves, stillGrowing, withBatterySizes } from "#src/ranking/sizing.ts";
import { toScenario } from "#src/inputs/inputs.ts";

describe("ranking every setup for the default household", () => {
  const runner = new ScenarioRunner(() => performance.now());
  // One year of weather, so each setup is one run and one row.
  const batch = rankingBatch({ ...defaultInputs(), weatherYears: 1 });
  const rows = batch.map(({ variant, scenario }) => toRow(variant, runner.run(scenario).result));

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
      expect(sum(row.selfConsumedParts)).toBeCloseTo(row.selfConsumedKWh, 6);
      expect(sum(row.consumptionParts)).toBeCloseTo(row.consumptionKWh, 6);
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

  it("scores self-sufficiency from imports, so a DC battery's stored solar counts", () => {
    const row = (id: string) => rows.find((candidate) => candidate.variant.setupId === id)!;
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
});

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

describe("searching battery sizes for the default household", async () => {
  const runner = new ScenarioRunner(() => performance.now());
  const inputs = { ...defaultInputs(), weatherYears: 1 };
  const sizes = batterySizes(inputs.batterySizing);
  const { rows, rounds, batch } = await rankInRounds(inputs, async (runs, onResult) => {
    const results = runs.map(({ scenario }, index) => {
      const result = runner.run(scenario).result;
      onResult(index + 1);
      return { result, workerIndex: 0, roundTripMs: 0, overheadMs: 0 };
    });
    return { results, wallMs: 1, runsPerSecond: 0 };
  });
  const costed = withLifetimeFigures(rows, inputs);
  const curves = sizeCurves(costed, inputs);

  it("tries every battery setup at the smallest size, and stops each past both bests", () => {
    expect(curves.size).toBe(variants().filter(hasBattery).length);
    for (const curve of curves.values()) {
      expect(curve.points[0]!.kWh).toBe(sizes[0]);
      const kWhs = curve.points.map((entry) => entry.kWh);
      expect(kWhs).toEqual(sizes.slice(0, kWhs.length));
      expect(stillGrowing(curve.points, sizes.length)).toBe(false);
      expect(curve.mayBeLarger).toBe(false);
    }
  });

  it("runs fewer than every size, in one round per size at most", () => {
    expect(batch.results.length).toBeLessThan(mostRuns(inputs));
    expect(rounds).toBeLessThanOrEqual(sizes.length);
  });

  it("picks the size with the highest net saving and the one with the least carbon", () => {
    for (const curve of curves.values()) {
      for (const entry of curve.points) {
        expect(curve.bestForCost.netSavingPounds).toBeGreaterThanOrEqual(entry.netSavingPounds);
        expect(curve.bestForCarbon.lifetimeKg).toBeLessThanOrEqual(entry.lifetimeKg);
      }
    }
  });

  it("ranks each battery setup at its best sizes only: one row, or two when they differ", () => {
    const shown = withBatterySizes(costed, inputs);
    for (const curve of curves.values()) {
      const mine = shown.filter((row) => row.variant.setupId === curve.setupId);
      const differ = curve.bestForCost.kWh !== curve.bestForCarbon.kWh;
      const roles = mine.map((row) => row.sizing!.role).sort();
      expect(roles).toEqual(differ ? ["carbon", "cost"] : ["both"]);
      for (const row of mine) {
        const best = row.sizing!.role === "carbon" ? curve.bestForCarbon : curve.bestForCost;
        expect(row.variant.batteryKWh).toBe(best.kWh);
      }
    }
    expect(shown.filter((row) => !hasBattery(row.variant))).toHaveLength(
      variants().filter((variant) => !hasBattery(variant)).length,
    );
  });

  it("measures each curve's no-battery point from the same devices without it", () => {
    const curve = curves.get("solar+ac-battery|flat|self-consumption")!;
    expect(curve.withoutBattery?.row.variant.id).toBe("solar|flat|none");
    // Without the battery there is less to make.
    expect(curve.withoutBattery!.embodiedKg).toBeLessThan(curve.points[0]!.embodiedKg);
  });
});
