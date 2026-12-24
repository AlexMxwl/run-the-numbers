import { describe, expect, it } from "vite-plus/test";
import { STEPS_PER_DAY } from "#src/shared/time.ts";
import { HotWaterTank, type HotWaterParams } from "#src/simulation/devices/hot-water.ts";
import { TEST_HEATING } from "../../test-household.ts";

/**
 * These tests check rules that must hold for any cylinder, rather than
 * expected values for the default one. Each rule runs over two weeks for
 * several parameter sets, and works out what to expect from the parameters.
 */
const DEFAULT_TANK = TEST_HEATING.hotWater;
const CASES: Record<string, HotWaterParams> = {
  default: DEFAULT_TANK,
  "small cylinder, heavy use": { ...DEFAULT_TANK, volumeLitres: 120, dailyUseKWh: 8 },
  "large, cooler cylinder": { ...DEFAULT_TANK, volumeLitres: 300, setpointC: 45 },
  "reheats early": { ...DEFAULT_TANK, reheatBelowTemperatureC: 46 },
  "reheats late": { ...DEFAULT_TANK, reheatBelowTemperatureC: 18 },
  "poorly insulated": { ...DEFAULT_TANK, standingLossKWhPerDay: 4 },
};

/** Heater sizes to try, as the most heat it can add in one step, kWh. */
const HEATERS_KWH = { "large heater": 4, "small heater": 0.5 };

const DAYS = 14;
const TOLERANCE = 1e-6;
/**
 * How close to full counts as full. Much tighter than `TOLERANCE`: a tank
 * left a fraction of a watt-hour short is not full, and tops up next step.
 */
const FULL_TOLERANCE = 1e-9;

interface StepRecord {
  step: number;
  /** Stored energy at the start of the step, before the draw. */
  startKWh: number;
  /** Stored energy after the draw, before heating. */
  afterDrawKWh: number;
  /** Energy actually removed by the draw. */
  drawnKWh: number;
  /** Hot water asked for but not available this step. */
  unmetKWh: number;
  heatKWh: number;
  /** Stored energy at the end of the step. */
  endKWh: number;
}

/** Run the tank for `DAYS` days in the same order as the engine: draw, ask for heat, heat. */
function runTank(params: HotWaterParams, heaterKWh: number): StepRecord[] {
  const tank = new HotWaterTank(params);
  const records: StepRecord[] = [];
  for (let step = 0; step < DAYS * STEPS_PER_DAY; step++) {
    const startKWh = tank.storedKWh;
    const unmetBefore = tank.unmetKWh;
    tank.draw(step % STEPS_PER_DAY);
    const afterDrawKWh = tank.storedKWh;
    const heatKWh = tank.heatWantedKWh(heaterKWh);
    tank.apply(heatKWh);
    records.push({
      step,
      startKWh,
      afterDrawKWh,
      drawnKWh: startKWh - afterDrawKWh,
      unmetKWh: tank.unmetKWh - unmetBefore,
      heatKWh,
      endKWh: tank.storedKWh,
    });
  }
  return records;
}

describe("hot water tank", () => {
  for (const [name, params] of Object.entries(CASES)) {
    describe(name, () => {
      it("holds the energy to heat its volume of water from mains to setpoint", () => {
        // Water's specific heat is 4.186 kJ per litre per K. Dividing by
        // 3,600 kJ per kWh gives kWh per litre per K. A temperature rise is
        // the same in °C and in K, so the °C difference can be used directly.
        const expectedKWh =
          (params.volumeLitres * 4.186 * (params.setpointC - params.coldWaterC)) / 3600;
        expect(new HotWaterTank(params).capacityKWh).toBeCloseTo(expectedKWh, 9);
      });

      for (const [heaterName, heaterKWh] of Object.entries(HEATERS_KWH)) {
        describe(heaterName, () => {
          const capacityKWh = new HotWaterTank(params).capacityKWh;
          const thresholdKWh =
            (params.volumeLitres * 4.186 * (params.reheatBelowTemperatureC - params.coldWaterC)) /
            3600;
          const records = runTank(params, heaterKWh);

          it("stays between empty and full", () => {
            const wrong = records.filter(
              (record) => record.endKWh < -TOLERANCE || record.endKWh > capacityKWh + TOLERANCE,
            );
            expect(wrong).toEqual([]);
          });

          it("draws each day's use and standing loss, counting any shortfall as unmet", () => {
            const wrong: string[] = [];
            for (let day = 0; day < DAYS; day++) {
              const dayRecords = records.slice(day * STEPS_PER_DAY, (day + 1) * STEPS_PER_DAY);
              const wantedKWh = dayRecords.reduce(
                (total, record) => total + record.drawnKWh + record.unmetKWh,
                0,
              );
              const expectedKWh = params.dailyUseKWh + params.standingLossKWhPerDay;
              if (Math.abs(wantedKWh - expectedKWh) > TOLERANCE) {
                wrong.push(`day ${day}: ${wantedKWh} kWh, expected ${expectedKWh} kWh`);
              }
            }
            expect(wrong).toEqual([]);
          });

          it("only falls short when the tank has run empty", () => {
            const wrong = records.filter(
              (record) => record.unmetKWh > TOLERANCE && record.afterDrawKWh > TOLERANCE,
            );
            expect(wrong).toEqual([]);
          });

          it("never asks for more than the heater gives or the tank holds", () => {
            const wrong = records.filter(
              (record) =>
                record.heatKWh > heaterKWh + TOLERANCE ||
                record.heatKWh > capacityKWh - record.afterDrawKWh + TOLERANCE,
            );
            expect(wrong).toEqual([]);
          });

          it("starts heating below the threshold and keeps going until full", () => {
            const wrong: string[] = [];
            let reheating = false;
            for (const record of records) {
              if (record.afterDrawKWh < thresholdKWh - TOLERANCE) reheating = true;
              const asked = record.heatKWh > 0;
              if (reheating && !asked && record.afterDrawKWh < capacityKWh - TOLERANCE) {
                wrong.push(`step ${record.step}: stopped before full`);
              }
              if (!reheating && asked) wrong.push(`step ${record.step}: heated above threshold`);
              if (record.endKWh >= capacityKWh - FULL_TOLERANCE) reheating = false;
            }
            expect(wrong).toEqual([]);
          });
        });
      }
    });
  }
});

describe("reheat temperature", () => {
  it("stays put when the stored or mains water temperature changes", () => {
    for (const change of [{ setpointC: 60 }, { coldWaterC: 5 }]) {
      const params = { ...DEFAULT_TANK, ...change };
      const tank = new HotWaterTank(params);
      const thresholdC =
        params.coldWaterC + (tank.reheatBelowKWh * 3600) / (4.186 * params.volumeLitres);
      expect(thresholdC).toBeCloseTo(params.reheatBelowTemperatureC, 9);
    }
  });
});

describe("legionella cycle", () => {
  const KWH_PER_LITRE_K = 4.186 / 3600;
  const params = DEFAULT_TANK;
  const intervalSteps = params.legionellaIntervalDays * STEPS_PER_DAY;

  it("needs the heat to raise the whole cylinder from its setpoint to the legionella temperature", () => {
    const tank = new HotWaterTank(params);
    const expected =
      params.volumeLitres * KWH_PER_LITRE_K * (params.legionellaTemperatureC - params.setpointC);
    expect(tank.legionellaBoostKWh).toBeCloseTo(expected, 9);
  });

  it("is due only in the last day before its deadline", () => {
    const tank = new HotWaterTank(params);
    expect(tank.legionellaDue(intervalSteps - STEPS_PER_DAY - 1)).toBe(false);
    expect(tank.legionellaDue(intervalSteps - STEPS_PER_DAY)).toBe(true);
  });

  it("must run only when it would otherwise miss its deadline", () => {
    const tank = new HotWaterTank(params);
    const stepsNeeded = Math.ceil(tank.legionellaRemainingKWh() / tank.immersionStepKWh) + 1;
    expect(tank.legionellaMustRun(intervalSteps - stepsNeeded - 1)).toBe(false);
    expect(tank.legionellaMustRun(intervalSteps - stepsNeeded)).toBe(true);
  });

  it("raises a full cylinder by the boost, then sets the next deadline an interval later", () => {
    const tank = new HotWaterTank(params);
    const start = intervalSteps - STEPS_PER_DAY;
    let heat = 0;
    let step = start;
    do heat += tank.runLegionella(step++);
    while (tank.legionellaRunning);
    expect(heat).toBeCloseTo(tank.legionellaBoostKWh, 9);
    expect(tank.storedKWh).toBeCloseTo(tank.capacityKWh + tank.legionellaBoostKWh, 9);
    expect(tank.legionellaDueStep).toBe(step + intervalSteps);
    expect(heat / (step - start)).toBeLessThanOrEqual(tank.immersionStepKWh + TOLERANCE);
  });

  it("is never due when turned off", () => {
    const tank = new HotWaterTank({ ...params, legionellaIntervalDays: 0 });
    expect(tank.legionellaDue(1_000_000)).toBe(false);
    expect(tank.legionellaMustRun(1_000_000)).toBe(false);
  });
});
