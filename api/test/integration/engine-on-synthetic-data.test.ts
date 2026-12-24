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
  type BatteryCoupling,
  type Conditions,
  type ControlStrategy,
  type DeviceSelection,
  STEP_HOURS,
  SelfConsumptionStrategy,
  TimeOfUseStrategy,
  deviceCombinations,
  simulate,
} from "@rtn/domain";
import { describe, expect, it } from "vite-plus/test";
import type { TariffKind } from "#src/provider.ts";
import { DEFAULT_REQUEST, generateSyntheticConditions } from "#src/synthetic/index.ts";
import { BUNDLED_DEFAULTS, defaultHousehold } from "#src/defaults.ts";

const TARIFFS: TariffKind[] = ["flat", "heat-pump", "dynamic"];
/** Two seeds give two different years of weather, carbon and prices. */
const SEEDS = [1, 2];
const STRATEGIES: (() => ControlStrategy)[] = [
  () => new SelfConsumptionStrategy(),
  () => new TimeOfUseStrategy(),
];
const TOLERANCE_KWH = 1e-4;
/** How far the home may cool while the heat pump, which heats the water first, is doing that. */
const HOT_WATER_DIP_C = 0.5;

const label = (devices: DeviceSelection) =>
  Object.entries(devices)
    .filter(([, on]) => on)
    .map(([name]) => name)
    .join("+");

/** List every step that breaks a rule, as readable messages. */
function ruleBreaks(
  devices: DeviceSelection,
  coupling: BatteryCoupling,
  conditions: Conditions,
  strategy: ControlStrategy,
): string[] {
  const household = defaultHousehold(devices, coupling);
  const record = simulate(household, conditions, strategy);
  const wrong: string[] = [];
  const dc = coupling === "dc";
  const inverterEfficiency = household.solar ? household.solar.inverterEfficiency : 1;
  const rectifierEfficiency = household.solar ? household.solar.rectifierEfficiency : 1;
  // Energy = power × time: kW × hours per step = kWh per step.
  const batteryStepKWh = household.battery ? household.battery.powerKW * STEP_HOURS : 0;
  const batteryCapacityKWh = household.battery ? household.battery.capacityKWh : 0;
  const batteryReserveKWh = household.battery
    ? household.battery.capacityKWh * household.battery.reserveFraction
    : 0;
  const { nightSetpointC } = BUNDLED_DEFAULTS.heating.building;
  const evStepKWh = BUNDLED_DEFAULTS.ev.chargerKW * STEP_HOURS;
  const evTargetKWh = BUNDLED_DEFAULTS.ev.batteryKWh * BUNDLED_DEFAULTS.ev.targetFraction;

  for (let step = 0; step < conditions.steps; step++) {
    // Energy in must equal energy out at every step.
    const sourcesKWh =
      record.solarKWh[step]! + record.gridImportKWh[step]! + record.batteryDischargeKWh[step]!;
    const sinksKWh =
      record.applianceLoadKWh[step]! +
      record.heatingKWh[step]! +
      record.hotWaterKWh[step]! +
      record.legionellaKWh[step]! +
      record.evChargeKWh[step]! +
      record.batteryChargeKWh[step]! +
      record.gridExportKWh[step]!;
    if (Math.abs(sourcesKWh - sinksKWh) > TOLERANCE_KWH) wrong.push(`step ${step}: unbalanced`);

    // Every kWh the panels make is used, stored, clipped or lost in the inverter.
    const solarAc = record.solarKWh[step]!;
    const solarAccounted =
      solarAc / inverterEfficiency +
      record.solarToBatteryKWh[step]! +
      record.solarClippedKWh[step]!;
    if (Math.abs(record.solarGeneratedKWh[step]! - solarAccounted) > TOLERANCE_KWH) {
      wrong.push(`step ${step}: solar unbalanced`);
    }

    if (record.gridImportKWh[step]! > 0 && record.gridExportKWh[step]! > 0) {
      wrong.push(`step ${step}: importing and exporting at once`);
    }

    if (devices.battery) {
      // Energy at the battery's own terminals: AC for an AC-coupled battery, DC for a DC-coupled one.
      const inKWh = dc
        ? record.solarToBatteryKWh[step]! + record.batteryChargeKWh[step]! * rectifierEfficiency
        : record.batteryChargeKWh[step]!;
      const outKWh = dc
        ? record.batteryDischargeKWh[step]! / inverterEfficiency
        : record.batteryDischargeKWh[step]!;
      if (inKWh > 0 && outKWh > 0)
        wrong.push(`step ${step}: battery charging and discharging at once`);
      const storedKWh = record.batteryStoredKWh[step]!;
      if (storedKWh < batteryReserveKWh - TOLERANCE_KWH) wrong.push(`step ${step}: below reserve`);
      if (storedKWh > batteryCapacityKWh + TOLERANCE_KWH) {
        wrong.push(`step ${step}: battery over capacity`);
      }
      if (inKWh > batteryStepKWh + TOLERANCE_KWH || outKWh > batteryStepKWh + TOLERANCE_KWH) {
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

    // The heat pump should keep the home near its setpoints, the lower of which is at night.
    if (devices.heatPump && record.indoorTemperatureC[step]! < nightSetpointC - HOT_WATER_DIP_C) {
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
          // A DC-coupled battery needs solar panels to share an inverter with.
          const couplings: BatteryCoupling[] =
            devices.battery && devices.solar ? ["ac", "dc"] : ["ac"];
          for (const coupling of couplings) {
            for (const makeStrategy of STRATEGIES) {
              const strategy = makeStrategy();
              const name = `${label(devices)}${devices.battery ? `, ${coupling}-coupled` : ""}`;
              it(`keeps every rule: ${name}, ${strategy.name}`, () => {
                expect(ruleBreaks(devices, coupling, conditions, strategy)).toEqual([]);
              });
            }
          }
        }
      });
    }
  }
});
