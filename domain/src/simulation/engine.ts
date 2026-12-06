import type { ControlStrategy, Dispatch, DispatchInput } from "#src/control/strategy.ts";
import type { Conditions } from "#src/shared/conditions.ts";
import { STEPS_PER_DAY } from "#src/shared/time.ts";
import { BaseLoad } from "./devices/base-load.ts";
import { Battery } from "./devices/battery.ts";
import { Building } from "./devices/building.ts";
import { ElectricVehicle } from "./devices/electric-vehicle.ts";
import { HeatPump } from "./devices/heat-pump.ts";
import { HotWaterTank } from "./devices/hot-water.ts";
import { SolarArray } from "./devices/solar.ts";
import type { HouseholdConfig } from "./household.ts";

/** Every series recorded by the engine, one value per step. Energies are kWh per step. */
export const CHANNELS = [
  "solarKWh",
  "baseLoadKWh",
  /** Heat pump electricity for space heating. */
  "heatingKWh",
  /** Heat pump electricity for hot water. */
  "hotWaterKWh",
  /** Heat delivered by the heat pump, space heating plus hot water. */
  "heatDeliveredKWh",
  "evChargeKWh",
  "batteryChargeKWh",
  "batteryDischargeKWh",
  "gridImportKWh",
  "gridExportKWh",
  /** End-of-step states. */
  "batteryStoredKWh",
  "evStoredKWh",
  "hotWaterStoredKWh",
  "indoorTemperatureC",
] as const;

export type Channel = (typeof CHANNELS)[number];

/** The full half-hourly record of a run: one Float32Array per channel. */
export type SimulationRecord = { readonly [K in Channel]: Float32Array };

/** Allocate an empty record for `steps` steps. Reuse it across runs to avoid allocation. */
export function createRecord(steps: number): SimulationRecord {
  const record = {} as Record<Channel, Float32Array>;
  for (const channel of CHANNELS) record[channel] = new Float32Array(steps);
  return record;
}

/**
 * Simulate one household for one year of conditions.
 *
 * Each step follows the six-step loop in DOMAIN.md: read conditions, ask the
 * generators what they produce, ask the loads what they want, let the
 * strategy decide the flexible flows, update device state, and record. Grid
 * import and export are whatever balances the step, so energy is conserved
 * by construction. The loop allocates nothing.
 */
export function simulate(
  household: HouseholdConfig,
  conditions: Conditions,
  strategy: ControlStrategy,
  record: SimulationRecord = createRecord(conditions.steps),
): SimulationRecord {
  const steps = conditions.steps;
  const year = conditions.year;

  const baseLoad = new BaseLoad(household.baseLoad, year, steps).perStepKWh;
  const solar = household.solar ? new SolarArray(household.solar) : null;
  const battery = household.battery ? new Battery(household.battery) : null;
  const heatPump = household.heating ? new HeatPump(household.heating.heatPump) : null;
  const building = household.heating ? new Building(household.heating.building) : null;
  const tank = household.heating ? new HotWaterTank(household.heating.hotWater) : null;
  const ev = household.ev ? new ElectricVehicle(household.ev, year, steps) : null;

  const temperature = conditions.temperatureC;
  const irradiance = conditions.irradianceWm2;
  const {
    solarKWh,
    baseLoadKWh,
    heatingKWh,
    hotWaterKWh,
    heatDeliveredKWh,
    evChargeKWh,
    batteryChargeKWh,
    batteryDischargeKWh,
    gridImportKWh,
    gridExportKWh,
    batteryStoredKWh,
    evStoredKWh,
    hotWaterStoredKWh,
    indoorTemperatureC,
  } = record;

  const input: DispatchInput = {
    step: 0,
    slot: 0,
    solarKWh: 0,
    fixedLoadKWh: 0,
    batteryMaxChargeKWh: 0,
    batteryMaxDischargeKWh: 0,
    evMaxChargeKWh: 0,
    evChargerStepKWh: ev ? ev.maxStepKWh : 0,
    evNeededKWh: 0,
    evStepsUntilDeparture: 1 << 30,
  };
  const out: Dispatch = { evChargeKWh: 0, batteryChargeKWh: 0, batteryDischargeKWh: 0 };
  strategy.prepare(conditions);

  let slot = 0;
  for (let step = 0; step < steps; step++) {
    // 1. Conditions for this step.
    const outdoorC = temperature[step]!;

    // 2. Generation.
    const pv = solar ? solar.generate(irradiance[step]!, outdoorC) : 0;

    // 3. Demand. The heat pump serves hot water first, then space heating with what capacity is left.
    const base = baseLoad[step]!;
    let heatingElectric = 0;
    let hotWaterElectric = 0;
    let heatDelivered = 0;
    if (heatPump && building && tank) {
      tank.draw(slot);
      const hotWaterHeat = tank.heatWantedKWh(heatPump.maxStepKWh);
      const spaceHeat = Math.min(
        building.heatWantedKWh(slot, outdoorC, base),
        heatPump.maxStepKWh - hotWaterHeat,
      );
      hotWaterElectric = hotWaterHeat / heatPump.hotWaterCop(outdoorC);
      heatingElectric = spaceHeat / heatPump.spaceCop(outdoorC);
      heatDelivered = hotWaterHeat + spaceHeat;
      tank.apply(hotWaterHeat);
      building.apply(spaceHeat, outdoorC, base);
    }
    const fixedLoad = base + heatingElectric + hotWaterElectric;
    if (ev) ev.advance(step);

    // 4. Control decides the flexible flows.
    input.step = step;
    input.slot = slot;
    input.solarKWh = pv;
    input.fixedLoadKWh = fixedLoad;
    input.batteryMaxChargeKWh = battery ? battery.maxChargeKWh() : 0;
    input.batteryMaxDischargeKWh = battery ? battery.maxDischargeKWh() : 0;
    input.evMaxChargeKWh = ev ? ev.maxChargeKWh() : 0;
    input.evNeededKWh = ev ? ev.neededKWh() : 0;
    input.evStepsUntilDeparture = ev ? ev.stepsUntilDeparture : 1 << 30;
    strategy.dispatch(input, out);

    // 5. Update device state, keeping the strategy within each device's limits.
    const evCharge = Math.max(0, Math.min(out.evChargeKWh, input.evMaxChargeKWh));
    const charge = Math.max(0, Math.min(out.batteryChargeKWh, input.batteryMaxChargeKWh));
    const discharge =
      charge > 0 ? 0 : Math.max(0, Math.min(out.batteryDischargeKWh, input.batteryMaxDischargeKWh));
    if (battery) battery.apply(charge, discharge);
    if (ev) ev.apply(evCharge);
    const net = pv + discharge - fixedLoad - evCharge - charge;

    // 6. Record.
    solarKWh[step] = pv;
    baseLoadKWh[step] = base;
    heatingKWh[step] = heatingElectric;
    hotWaterKWh[step] = hotWaterElectric;
    heatDeliveredKWh[step] = heatDelivered;
    evChargeKWh[step] = evCharge;
    batteryChargeKWh[step] = charge;
    batteryDischargeKWh[step] = discharge;
    gridImportKWh[step] = net < 0 ? -net : 0;
    gridExportKWh[step] = net > 0 ? net : 0;
    batteryStoredKWh[step] = battery ? battery.stateOfChargeKWh : 0;
    evStoredKWh[step] = ev ? ev.stateOfChargeKWh : 0;
    hotWaterStoredKWh[step] = tank ? tank.storedKWh : 0;
    indoorTemperatureC[step] = building ? building.indoorTemperatureC : Number.NaN;

    if (++slot === STEPS_PER_DAY) slot = 0;
  }

  return record;
}
