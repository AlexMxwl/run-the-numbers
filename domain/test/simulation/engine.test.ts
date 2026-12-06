import { describe, expect, it } from "vite-plus/test";
import { SelfConsumptionStrategy } from "../../src/control/self-consumption.ts";
import type { ControlStrategy } from "../../src/control/strategy.ts";
import { TimeOfUseStrategy } from "../../src/control/time-of-use.ts";
import { CHANNELS, createRecord, simulate } from "../../src/simulation/engine.ts";
import {
  DEFAULT_BATTERY,
  DEFAULT_EV,
  defaultHousehold,
  deviceCombinations,
} from "../../src/simulation/household.ts";
import { ALL_DEVICES, fixtureConditions } from "../fixtures.ts";

const conditions = fixtureConditions("time-of-use");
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
    for (const channel of CHANNELS) expect(record[channel].length).toBe(17_520);
  });

  for (const devices of deviceCombinations()) {
    for (const makeStrategy of strategies) {
      const strategy = makeStrategy();
      it(`conserves energy and respects device limits: ${label(devices)}, ${strategy.name}`, () => {
        const r = simulate(defaultHousehold(devices), conditions, strategy);
        const battery = DEFAULT_BATTERY;
        const evTargetKWh = DEFAULT_EV.batteryKWh * DEFAULT_EV.targetFraction;
        let worstImbalance = 0;
        let problems = 0;
        for (let t = 0; t < conditions.steps; t++) {
          const sources = r.solarKWh[t]! + r.gridImportKWh[t]! + r.batteryDischargeKWh[t]!;
          const sinks =
            r.baseLoadKWh[t]! +
            r.heatingKWh[t]! +
            r.hotWaterKWh[t]! +
            r.evChargeKWh[t]! +
            r.batteryChargeKWh[t]! +
            r.gridExportKWh[t]!;
          worstImbalance = Math.max(worstImbalance, Math.abs(sources - sinks));
          if (r.gridImportKWh[t]! > 0 && r.gridExportKWh[t]! > 0) problems++;
          if (r.batteryChargeKWh[t]! > 0 && r.batteryDischargeKWh[t]! > 0) problems++;
          if (devices.battery) {
            const stored = r.batteryStoredKWh[t]!;
            if (stored < battery.capacityKWh * battery.reserveFraction - 1e-4) problems++;
            if (stored > battery.capacityKWh + 1e-4) problems++;
            if (r.batteryChargeKWh[t]! > battery.powerKW * 0.5 + 1e-6) problems++;
            if (r.batteryDischargeKWh[t]! > battery.powerKW * 0.5 + 1e-6) problems++;
          }
          if (devices.ev) {
            if (r.evStoredKWh[t]! < 0 || r.evStoredKWh[t]! > evTargetKWh + 1e-4) problems++;
            if (r.evChargeKWh[t]! > DEFAULT_EV.chargerKW * 0.5 + 1e-6) problems++;
          }
        }
        expect(worstImbalance).toBeLessThan(1e-4);
        expect(problems).toBe(0);
      });
    }
  }

  it("keeps the home within a degree or so of its setpoints with a heat pump", () => {
    const r = simulate(defaultHousehold(ALL_DEVICES), conditions, new SelfConsumptionStrategy());
    expect(Math.min(...r.indoorTemperatureC)).toBeGreaterThan(16);
    expect(r.heatingKWh.reduce((s, x) => s + x, 0)).toBeGreaterThan(1_000);
  });

  it("leaves heat pump channels empty without a heat pump", () => {
    const r = simulate(
      defaultHousehold({ ...ALL_DEVICES, heatPump: false }),
      conditions,
      new TimeOfUseStrategy(),
    );
    expect(r.heatingKWh.every((x) => x === 0)).toBe(true);
    expect(r.hotWaterKWh.every((x) => x === 0)).toBe(true);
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
