/**
 * Integration test: runs the simulation engine from @rtn/domain on the real
 * synthetic generators in this package, and checks rules that must hold for
 * any conditions.
 *
 * The domain tests use their own made-up test conditions so they stay independent
 * of the generators. This test closes the gap: it makes sure the engine still
 * behaves on the more realistic data the app will actually feed it. It lives
 * in api because api already depends on domain, never the other way round.
 *
 * Integration tests cover several source files at once, so they sit under
 * test/integration rather than mirroring a single file in src.
 */
import {
  type Conditions,
  type ControlStrategy,
  DEFAULT_BATTERY,
  DEFAULT_EV,
  type DeviceSelection,
  STEP_HOURS,
  SelfConsumptionStrategy,
  TimeOfUseStrategy,
  defaultHousehold,
  deviceCombinations,
  simulate,
} from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import type { TariffKind } from "../../src/provider.ts";
import { DEFAULT_REQUEST, generateSyntheticConditions } from "../../src/synthetic/index.ts";

const TARIFFS: TariffKind[] = ["flat", "time-of-use", "dynamic"];
/** Two seeds give two different years of weather, carbon and prices. */
const SEEDS = [1, 2];
const STRATEGIES: (() => ControlStrategy)[] = [
  () => new SelfConsumptionStrategy(),
  () => new TimeOfUseStrategy(),
];
const TOLERANCE_KWH = 1e-4;

const label = (devices: DeviceSelection) =>
  Object.entries(devices)
    .filter(([, on]) => on)
    .map(([name]) => name)
    .join("+");

/** List every step that breaks a rule, as readable messages. */
function ruleBreaks(
  devices: DeviceSelection,
  conditions: Conditions,
  strategy: ControlStrategy,
): string[] {
  const record = simulate(defaultHousehold(devices), conditions, strategy);
  const wrong: string[] = [];
  // Energy = power × time: kW × hours per step = kWh per step.
  const batteryStepKWh = DEFAULT_BATTERY.powerKW * STEP_HOURS;
  const batteryReserveKWh = DEFAULT_BATTERY.capacityKWh * DEFAULT_BATTERY.reserveFraction;
  const evStepKWh = DEFAULT_EV.chargerKW * STEP_HOURS;
  const evTargetKWh = DEFAULT_EV.batteryKWh * DEFAULT_EV.targetFraction;

  for (let step = 0; step < conditions.steps; step++) {
    // Energy in must equal energy out at every step.
    const sourcesKWh =
      record.solarKWh[step]! + record.gridImportKWh[step]! + record.batteryDischargeKWh[step]!;
    const sinksKWh =
      record.baseLoadKWh[step]! +
      record.heatingKWh[step]! +
      record.hotWaterKWh[step]! +
      record.evChargeKWh[step]! +
      record.batteryChargeKWh[step]! +
      record.gridExportKWh[step]!;
    if (Math.abs(sourcesKWh - sinksKWh) > TOLERANCE_KWH) wrong.push(`step ${step}: unbalanced`);

    if (record.gridImportKWh[step]! > 0 && record.gridExportKWh[step]! > 0) {
      wrong.push(`step ${step}: importing and exporting at once`);
    }

    if (devices.battery) {
      if (record.batteryChargeKWh[step]! > 0 && record.batteryDischargeKWh[step]! > 0) {
        wrong.push(`step ${step}: battery charging and discharging at once`);
      }
      const storedKWh = record.batteryStoredKWh[step]!;
      if (storedKWh < batteryReserveKWh - TOLERANCE_KWH) wrong.push(`step ${step}: below reserve`);
      if (storedKWh > DEFAULT_BATTERY.capacityKWh + TOLERANCE_KWH) {
        wrong.push(`step ${step}: battery over capacity`);
      }
      if (
        record.batteryChargeKWh[step]! > batteryStepKWh + TOLERANCE_KWH ||
        record.batteryDischargeKWh[step]! > batteryStepKWh + TOLERANCE_KWH
      ) {
        wrong.push(`step ${step}: battery over its power limit`);
      }
    }

    if (devices.ev) {
      const storedKWh = record.evStoredKWh[step]!;
      if (storedKWh < 0 || storedKWh > evTargetKWh + TOLERANCE_KWH) {
        wrong.push(`step ${step}: EV charge out of range`);
      }
      if (record.evChargeKWh[step]! > evStepKWh + TOLERANCE_KWH) {
        wrong.push(`step ${step}: EV over charger limit`);
      }
    }

    // The heat pump should keep the home near its setpoints (17 °C at night, 20 °C by day).
    if (devices.heatPump && record.indoorTemperatureC[step]! < 16) {
      wrong.push(`step ${step}: home too cold`);
    }
  }
  return wrong;
}

describe("engine on synthetic data", () => {
  for (const tariff of TARIFFS) {
    for (const seed of SEEDS) {
      describe(`${tariff} tariff, seed ${seed}`, () => {
        const conditions = generateSyntheticConditions({ ...DEFAULT_REQUEST, tariff }, { seed });

        for (const devices of deviceCombinations()) {
          for (const makeStrategy of STRATEGIES) {
            const strategy = makeStrategy();
            it(`keeps every rule: ${label(devices)}, ${strategy.name}`, () => {
              expect(ruleBreaks(devices, conditions, strategy)).toEqual([]);
            });
          }
        }
      });
    }
  }
});
