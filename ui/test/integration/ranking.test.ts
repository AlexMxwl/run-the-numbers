import { WEEKDAYS_PER_YEAR } from "@rtn/domain";
import { ScenarioRunner } from "@rtn/worker";
import { describe, expect, it } from "vite-plus/test";
import { type CarbonRow, carbonByMonth } from "#src/charts/monthly.ts";
import { defaultInputs } from "#src/inputs/inputs.ts";
import { batterySizes } from "#src/inputs/battery-sizes.ts";
import {
  RANKED_STRATEGIES,
  hasBattery,
  inputsFor,
  rankingBatch,
  variants,
} from "#src/ranking/permutations.ts";
import {
  type Parts,
  type RankedRow,
  againstBaseline,
  bestPerDeviceSet,
  isBaseline,
  toRow,
  withEndUse,
  withFuelPrices,
  withLifetimeFigures,
} from "#src/ranking/ranking.ts";
import { type RunRound, mostRuns, rankInRounds } from "#src/ranking/rounds.ts";
import { sizeCurves, stillGrowing, withBatterySizes } from "#src/ranking/sizing.ts";
import { averageYears } from "#src/ranking/years.ts";
import { switchesCooking, toScenario } from "#src/inputs/inputs.ts";
import { BUNDLED_DEFAULTS } from "@rtn/api";

describe("ranking every setup for the default household", () => {
  const runner = new ScenarioRunner(() => performance.now());
  // One year of weather, so each setup is one run and one row.
  const batch = rankingBatch({ ...defaultInputs(BUNDLED_DEFAULTS), weatherYears: 1 });
  const results = batch.map(({ scenario }) => runner.run(scenario).result);
  const inputs = defaultInputs(BUNDLED_DEFAULTS);
  const drivingKWh = inputs.ev.weekdayKm * WEEKDAYS_PER_YEAR * inputs.ev.kWhPerKm;
  const { cooking } = inputs.applianceLoad;
  const rows = withEndUse(
    batch.map(({ variant }, index) => toRow(variant, results[index]!)),
    drivingKWh,
    ({ variant }) => ({
      usedKWh:
        cooking.energy[
          switchesCooking(inputs, variant.deviceSet.devices) ? "electric" : cooking.today
        ].electricKWh,
      electricKWh: cooking.energy.electric.electricKWh,
    }),
  );
  const row = (id: string) => rows.find((candidate) => candidate.variant.setupId === id)!;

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

  it("counts solar used as it is made exactly as imports do", () => {
    // With no battery, a step's solar meets its load and imports make up the rest.
    for (const each of rows.filter((r) => !r.variant.deviceSet.devices.battery)) {
      expect(each.selfConsumedKWh).toBeCloseTo(each.consumptionKWh - each.gridImportKWh, 3);
    }
  });

  it("counts a battery's stored solar as the home's own, however it is wired", () => {
    const share = (each: RankedRow) =>
      each.endUse!.appliances.selfSuppliedKWh / each.endUse!.appliances.usedKWh;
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
    const electricShare = each.solarParts.heating / each.consumptionParts.heating;
    expect(heatShare).toBeCloseTo(electricShare, 1);
  });

  it("measures every setup of the home on the same energy, driving the same whichever car does it", () => {
    const baseline = rows.find(isBaseline)!.endUse!;
    for (const each of rows) {
      expect(each.endUse!.transport!.usedKWh).toBe(drivingKWh);
      expect(each.endUse!.heating.usedKWh).toBe(baseline.heating.usedKWh);
      expect(each.endUse!.total.usedKWh).toBeCloseTo(baseline.total.usedKWh, 3);
    }
  });

  it("never scores self-sufficiency outside 0 to 100%", () => {
    for (const each of rows) {
      for (const use of [each.endUse!.appliances, each.endUse!.heating, each.endUse!.total]) {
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
      each!.endUse!.appliances.usedKWh + each!.endUse!.heating.usedKWh,
      6,
    );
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

/** Runs each round in this thread, one scenario at a time. */
function runIn(runner: ScenarioRunner): RunRound {
  return async (runs, onResult) => {
    const results = runs.map(({ scenario }, index) => {
      const result = runner.run(scenario).result;
      onResult(index + 1);
      return { result, workerIndex: 0, roundTripMs: 0, overheadMs: 0 };
    });
    return { results, wallMs: 1, runsPerSecond: 0 };
  };
}

describe("searching battery sizes for the default household", async () => {
  const runner = new ScenarioRunner(() => performance.now());
  const inputs = { ...defaultInputs(BUNDLED_DEFAULTS), weatherYears: 1 };
  const sizes = batterySizes(inputs.batterySizing);
  const {
    sizeRows: rows,
    sizeResults: results,
    rounds,
    batch,
  } = await rankInRounds(inputs, runIn(runner));
  const costed = withLifetimeFigures(
    withFuelPrices(rows, results, inputs.fossil.prices).rows,
    inputs,
  );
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

describe("running only the best battery sizes in every year of weather", async () => {
  const runner = new ScenarioRunner(() => performance.now());
  // Solar and a battery only, to keep it quick: the search runs in one year, the rest in three.
  const inputs = {
    ...defaultInputs(BUNDLED_DEFAULTS),
    devices: { solar: true, battery: true, heatPump: false, ev: false },
    weatherYears: 3,
  };
  const ranking = await rankInRounds(inputs, runIn(runner));
  const searched = withLifetimeFigures(
    withFuelPrices(ranking.sizeRows, ranking.sizeResults, inputs.fossil.prices).rows,
    inputs,
  );
  const full = withLifetimeFigures(
    withFuelPrices(ranking.rows, ranking.results, inputs.fossil.prices).rows,
    inputs,
  );

  it("searches sizes in the first year alone", () => {
    for (const row of ranking.sizeRows) {
      expect(ranking.sizeResults.get(row.variant.id)!.years).toHaveLength(1);
    }
  });

  it("runs every year only for the setups without a battery and the best sizes", () => {
    const shown = withBatterySizes(searched, inputs, full);
    expect(new Set(ranking.rows.map((row) => row.variant.id))).toEqual(
      new Set(shown.map((row) => row.variant.id)),
    );
    for (const row of ranking.rows) {
      expect(ranking.results.get(row.variant.id)!.years).toHaveLength(3);
    }
    // The first year is not run twice.
    expect(ranking.batch.results).toHaveLength(ranking.sizeRows.length + ranking.rows.length * 2);
  });

  it("shows each best size from its runs in every year", () => {
    const byId = new Map(full.map((row) => [row.variant.id, row]));
    for (const row of withBatterySizes(searched, inputs, full)) {
      expect(row.totalCostPence).toBe(byId.get(row.variant.id)!.totalCostPence);
    }
  });

  it("takes no more runs than the most it said", () => {
    expect(ranking.batch.results.length).toBeLessThanOrEqual(mostRuns(inputs));
  });
});
