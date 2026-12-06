import { describe, expect, it } from "vite-plus/test";
import { SelfConsumptionStrategy } from "../../src/control/self-consumption.ts";
import type { ControlStrategy } from "../../src/control/strategy.ts";
import { TimeOfUseStrategy } from "../../src/control/time-of-use.ts";
import { STEP_HOURS } from "../../src/shared/time.ts";
import { CHANNELS, createRecord, simulate } from "../../src/simulation/engine.ts";
import {
  DEFAULT_BATTERY,
  DEFAULT_EV,
  defaultHousehold,
  deviceCombinations,
} from "../../src/simulation/household.ts";
import { ALL_DEVICES, fixtureConditions, roughConditions } from "../fixtures.ts";

/** The rule checks run on both the smooth and the rough year (see fixtures.ts). */
const FIXTURES = {
  smooth: fixtureConditions("time-of-use"),
  rough: roughConditions(),
};
const conditions = FIXTURES.smooth;
const strategies: (() => ControlStrategy)[] = [
  () => new SelfConsumptionStrategy(),
  () => new TimeOfUseStrategy(),
];
const label = (devices: object) =>
  Object.entries(devices)
    .filter(([, on]) => on)
    .map(([name]) => name)
    .join("+");

describe("simulation engine", () => {
  it("records every channel for every step", () => {
    const record = simulate(
      defaultHousehold(ALL_DEVICES),
      conditions,
      new SelfConsumptionStrategy(),
    );
    for (const channel of CHANNELS) expect(record[channel].length).toBe(conditions.steps);
  });

  for (const [fixtureName, conditions] of Object.entries(FIXTURES)) {
    for (const devices of deviceCombinations()) {
      for (const makeStrategy of strategies) {
        const strategy = makeStrategy();
        it(`conserves energy and respects device limits: ${fixtureName} year, ${label(devices)}, ${strategy.name}`, () => {
          const record = simulate(defaultHousehold(devices), conditions, strategy);
          const battery = DEFAULT_BATTERY;
          const evTargetKWh = DEFAULT_EV.batteryKWh * DEFAULT_EV.targetFraction;
          let worstImbalance = 0;
          let problems = 0;
          for (let step = 0; step < conditions.steps; step++) {
            const sources =
              record.solarKWh[step]! +
              record.gridImportKWh[step]! +
              record.batteryDischargeKWh[step]!;
            const sinks =
              record.baseLoadKWh[step]! +
              record.heatingKWh[step]! +
              record.hotWaterKWh[step]! +
              record.evChargeKWh[step]! +
              record.batteryChargeKWh[step]! +
              record.gridExportKWh[step]!;
            worstImbalance = Math.max(worstImbalance, Math.abs(sources - sinks));
            if (record.gridImportKWh[step]! > 0 && record.gridExportKWh[step]! > 0) problems++;
            if (record.batteryChargeKWh[step]! > 0 && record.batteryDischargeKWh[step]! > 0)
              problems++;
            if (devices.battery) {
              const stored = record.batteryStoredKWh[step]!;
              if (stored < battery.capacityKWh * battery.reserveFraction - 1e-4) problems++;
              if (stored > battery.capacityKWh + 1e-4) problems++;
              if (record.batteryChargeKWh[step]! > battery.powerKW * STEP_HOURS + 1e-6) problems++;
              if (record.batteryDischargeKWh[step]! > battery.powerKW * STEP_HOURS + 1e-6)
                problems++;
            }
            if (devices.ev) {
              if (record.evStoredKWh[step]! < 0 || record.evStoredKWh[step]! > evTargetKWh + 1e-4)
                problems++;
              if (record.evChargeKWh[step]! > DEFAULT_EV.chargerKW * STEP_HOURS + 1e-6) problems++;
            }
          }
          expect(worstImbalance).toBeLessThan(1e-4);
          expect(problems).toBe(0);
        });
      }
    }
  }

  for (const [fixtureName, conditions] of Object.entries(FIXTURES)) {
    it(`keeps the home within a degree or so of its setpoints with a heat pump: ${fixtureName} year`, () => {
      const record = simulate(
        defaultHousehold(ALL_DEVICES),
        conditions,
        new SelfConsumptionStrategy(),
      );
      expect(Math.min(...record.indoorTemperatureC)).toBeGreaterThan(16);
      expect(record.heatingKWh.reduce((total, value) => total + value, 0)).toBeGreaterThan(1_000);
    });
  }

  it("leaves heat pump channels empty without a heat pump", () => {
    const record = simulate(
      defaultHousehold({ ...ALL_DEVICES, heatPump: false }),
      conditions,
      new TimeOfUseStrategy(),
    );
    expect(record.heatingKWh.every((value) => value === 0)).toBe(true);
    expect(record.hotWaterKWh.every((value) => value === 0)).toBe(true);
  });

  it("gives identical results on repeat runs and when reusing a record", () => {
    const household = defaultHousehold(ALL_DEVICES);
    const first = simulate(household, conditions, new TimeOfUseStrategy());
    const reused = createRecord(conditions.steps);
    simulate(household, conditions, new SelfConsumptionStrategy(), reused);
    simulate(household, conditions, new TimeOfUseStrategy(), reused);
    for (const channel of CHANNELS) expect(reused[channel]).toEqual(first[channel]);
  });
});
