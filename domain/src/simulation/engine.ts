import type { ControlStrategy, Dispatch, DispatchInput } from "#src/control/strategy.ts";
import type { Conditions } from "#src/shared/conditions.ts";
import { STEPS_PER_DAY } from "#src/shared/time.ts";
import { ApplianceLoad } from "./devices/appliance-load.ts";
import { Battery } from "./devices/battery.ts";
import { Building } from "./devices/building.ts";
import { ElectricVehicle } from "./devices/electric-vehicle.ts";
import { HeatPump } from "./devices/heat-pump.ts";
import { HotWaterTank } from "./devices/hot-water.ts";
import { SolarArray } from "./devices/solar.ts";
import type { HouseholdConfig } from "./household.ts";

/** Every series recorded by the engine, one value per step. Energies are kWh per step. */
export const CHANNELS = [
  /** Solar energy delivered to the home's AC wiring. */
  "solarKWh",
  /** DC energy made by the panels, before the inverter. */
  "solarGeneratedKWh",
  /** Solar energy sent straight into a DC-coupled battery, DC. Always 0 for an AC-coupled battery. */
  "solarToBatteryKWh",
  /** Panel energy wasted because the inverter was at its limit, DC. */
  "solarClippedKWh",
  /** Energy lost turning DC into AC, or AC into DC, in the solar or hybrid inverter. */
  "conversionLossKWh",
  /**
   * Energy lost inside the battery, between its terminals and its cells. For an
   * AC-coupled battery this includes its own inverter; for a DC-coupled one, the cells alone.
   */
  "batteryLossKWh",
  /** Energy lost charging the EV: drawn from the wall but not stored in the car's battery. */
  "evChargingLossKWh",
  "applianceLoadKWh",
  /** Heat pump electricity for space heating. */
  "heatingKWh",
  /** Heat pump electricity for hot water: required reheating plus any early top-up. */
  "hotWaterKWh",
  /** Immersion heater electricity for legionella cycles. */
  "legionellaKWh",
  /** Heat delivered by the heat pump, space heating plus hot water. */
  "heatDeliveredKWh",
  "evChargeKWh",
  /** Energy the battery takes from, and gives back to, the home's AC wiring. */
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
 * Each step follows the six-step loop in docs/04-domain-model.md: read conditions, ask the
 * generators what they produce, ask the loads what they want, let the
 * strategy decide the flexible flows, update device state, and record. Grid
 * import and export are whatever balances the step, so energy is conserved
 * by construction. The loop allocates nothing.
 *
 * A DC-coupled battery shares the solar inverter, so the household must
 * have solar panels. The strategy works in AC terms throughout; the engine
 * turns its decisions into DC flows and inverter losses.
 */
export function simulate(
  household: HouseholdConfig,
  conditions: Conditions,
  strategy: ControlStrategy,
  record: SimulationRecord = createRecord(conditions.steps),
): SimulationRecord {
  const steps = conditions.steps;
  const year = conditions.year;

  const applianceLoad = new ApplianceLoad(household.applianceLoad, year, steps).perStepKWh;
  const solar = household.solar ? new SolarArray(household.solar) : null;
  const battery = household.battery ? new Battery(household.battery) : null;
  const heatPump = household.heating ? new HeatPump(household.heating.heatPump) : null;
  const building = household.heating ? new Building(household.heating.building) : null;
  const tank = household.heating ? new HotWaterTank(household.heating.hotWater) : null;
  const ev = household.ev ? new ElectricVehicle(household.ev, year, steps) : null;

  const dcBattery = battery !== null && battery.coupling === "dc";
  if (dcBattery && !solar) {
    throw new Error(
      "A DC-coupled battery shares the solar inverter, so the household needs solar panels.",
    );
  }
  const inverterStepKWh = solar ? solar.inverterStepKWh : 0;
  const inverterEfficiency = household.solar ? household.solar.inverterEfficiency : 1;
  const rectifierEfficiency = household.solar ? household.solar.rectifierEfficiency : 1;
  // Whether solar above the inverter's AC limit can go into a DC-coupled battery instead of being clipped.
  const storesClippedSolar =
    dcBattery && household.solar !== null && household.solar.storesClippedSolar;

  const temperature = conditions.temperatureC;
  const irradiance = conditions.irradianceWm2;
  const {
    solarKWh,
    solarGeneratedKWh,
    solarToBatteryKWh,
    solarClippedKWh,
    conversionLossKWh,
    batteryLossKWh,
    evChargingLossKWh,
    applianceLoadKWh,
    heatingKWh,
    hotWaterKWh,
    legionellaKWh,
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
    batteryMaxChargeFromSolarKWh: 0,
    batteryMaxChargeFromGridKWh: 0,
    batteryMaxDischargeKWh: 0,
    evMaxChargeKWh: 0,
    evChargerStepKWh: ev ? ev.maxStepKWh : 0,
    evNeededKWh: 0,
    evStepsUntilDeparture: 1 << 30,
    hotWaterMaxChargeKWh: 0,
    legionellaDue: false,
    legionellaStepKWh: 0,
    legionellaStepsUntilDue: 1 << 30,
  };
  const out: Dispatch = {
    evChargeKWh: 0,
    batteryChargeFromSolarKWh: 0,
    batteryChargeFromGridKWh: 0,
    batteryDischargeKWh: 0,
    hotWaterChargeKWh: 0,
    runLegionella: false,
  };
  strategy.prepare(conditions);

  let slot = 0;
  for (let step = 0; step < steps; step++) {
    // 1. Conditions for this step.
    const outdoorC = temperature[step]!;

    // 2. Generation. Panels make DC; the inverter turns it into AC, losing a little.
    const solarDc = solar ? solar.generateDcKWh(irradiance[step]!, outdoorC) : 0;
    const solarAsAc = solarDc * inverterEfficiency;
    // Normally the inverter clips anything above its limit straight away. If it can store
    // clipped solar in a DC-coupled battery, the battery takes the extra first, so clipping
    // is decided later.
    const solarAvailable = storesClippedSolar ? solarAsAc : Math.min(solarAsAc, inverterStepKWh);

    // 3. Demand. The heat pump serves hot water first, then space heating with what capacity is left.
    const appliance = applianceLoad[step]!;
    let heatingElectric = 0;
    let hotWaterElectric = 0;
    let heatDelivered = 0;
    // What is left of the heat pump's output after required reheating and space heating,
    // and the COP for hot water: together they bound an early top-up of the tank.
    let heatPumpSpareKWh = 0;
    let hotWaterCop = 1;
    if (heatPump && building && tank) {
      tank.draw(slot);
      // The heat pump serves one circuit at a time, hot water first: within the step, the
      // time spent reheating the tank and heating the building adds up to no more than the step.
      const hotWaterHeat = tank.heatWantedKWh(heatPump.maxStepKWh, step);
      const spaceHeat = Math.min(
        building.heatWantedKWh(slot, outdoorC, appliance),
        heatPump.maxStepKWh - hotWaterHeat,
      );
      hotWaterCop = heatPump.hotWaterCop(outdoorC);
      hotWaterElectric = hotWaterHeat / hotWaterCop;
      heatingElectric = spaceHeat / heatPump.spaceCop(outdoorC);
      heatDelivered = hotWaterHeat + spaceHeat;
      heatPumpSpareKWh = Math.max(0, heatPump.maxStepKWh - heatDelivered);
      tank.apply(hotWaterHeat);
      building.apply(spaceHeat, outdoorC, appliance);
    }
    // A legionella cycle that is running, or must start now to finish in time, is not the
    // strategy's choice, so it counts as fixed load.
    const legionellaForced = tank !== null && tank.legionellaMustRun(step);
    const legionellaStepKWh = tank
      ? Math.min(tank.immersionStepKWh, tank.legionellaRemainingKWh())
      : 0;
    const fixedLoad =
      appliance + heatingElectric + hotWaterElectric + (legionellaForced ? legionellaStepKWh : 0);
    if (ev) ev.advance(step);

    // 4. Control decides the flexible flows.
    input.step = step;
    input.slot = slot;
    // The battery's limits are at its own terminals; give them to the strategy in AC terms.
    const batteryRoom = battery ? battery.maxChargeKWh() : 0;
    const batteryAvailable = battery ? battery.maxDischargeKWh() : 0;
    input.solarKWh = solarAvailable;
    input.fixedLoadKWh = fixedLoad;
    if (dcBattery) {
      // Solar that would have made X kWh of AC is X / inverterEfficiency kWh of DC,
      // so the battery's DC room holds room × inverterEfficiency of AC-equivalent solar.
      input.batteryMaxChargeFromSolarKWh = batteryRoom * inverterEfficiency;
      // Grid energy passes through the inverter backwards, as a rectifier, losing a little.
      input.batteryMaxChargeFromGridKWh = Math.min(
        batteryRoom / rectifierEfficiency,
        inverterStepKWh,
      );
      input.batteryMaxDischargeKWh = Math.min(
        batteryAvailable * inverterEfficiency,
        inverterStepKWh,
      );
    } else {
      input.batteryMaxChargeFromSolarKWh = batteryRoom;
      input.batteryMaxChargeFromGridKWh = batteryRoom;
      input.batteryMaxDischargeKWh = batteryAvailable;
    }
    input.evMaxChargeKWh = ev ? ev.maxChargeKWh() : 0;
    input.evNeededKWh = ev ? ev.neededKWh() : 0;
    input.evStepsUntilDeparture = ev ? ev.stepsUntilDeparture : 1 << 30;
    input.hotWaterMaxChargeKWh = tank
      ? Math.min(heatPumpSpareKWh, tank.roomKWh()) / hotWaterCop
      : 0;
    // A strategy may only start the cycle once the heat pump has filled the tank to its setpoint.
    input.legionellaDue =
      tank !== null && !legionellaForced && tank.legionellaDue(step) && tank.isFull();
    input.legionellaStepKWh = legionellaStepKWh;
    input.legionellaStepsUntilDue =
      tank && Number.isFinite(tank.legionellaDueStep) ? tank.legionellaDueStep - step : 1 << 30;
    strategy.dispatch(input, out);

    // 5. Update device state, keeping the strategy within each device's limits.
    // Charging comes from solar first, then the grid fills whatever room is left.
    const evCharge = clamp(out.evChargeKWh, input.evMaxChargeKWh);
    const maxFromSolar = Math.min(input.batteryMaxChargeFromSolarKWh, solarAvailable);
    let fromSolar = clamp(out.batteryChargeFromSolarKWh, maxFromSolar);
    // Solar above the inverter's limit would be wasted, so an inverter that can store it
    // does so whatever the strategy says, as long as the battery has room.
    if (storesClippedSolar)
      fromSolar = Math.max(fromSolar, Math.min(maxFromSolar, solarAsAc - inverterStepKWh));
    let solarAc: number;
    let solarToBattery = 0;
    let fromGrid: number;
    let discharge: number;
    let loss: number;
    let batteryLoss = 0;
    if (dcBattery) {
      // Solar into the battery skips the inverter: X kWh of AC-equivalent is X / efficiency of DC.
      solarToBattery = fromSolar / inverterEfficiency;
      const roomLeftDc = batteryRoom - solarToBattery;
      fromGrid = clamp(
        out.batteryChargeFromGridKWh,
        Math.min(roomLeftDc / rectifierEfficiency, inverterStepKWh),
      );
      const charging = solarToBattery + fromGrid > 0;
      // The rest of the solar goes through the inverter, up to its limit. An inverter that
      // cannot store clipped solar takes no more from the panels in total than its rating,
      // so the battery's share comes out of that limit too.
      const solarLimit = storesClippedSolar ? inverterStepKWh : inverterStepKWh - fromSolar;
      solarAc = Math.min((solarDc - solarToBattery) * inverterEfficiency, solarLimit);
      // The battery shares what is left of the inverter's limit.
      discharge = charging
        ? 0
        : clamp(
            out.batteryDischargeKWh,
            Math.min(input.batteryMaxDischargeKWh, inverterStepKWh - solarAc),
          );
      const dischargeDc = discharge / inverterEfficiency;
      const fromGridDc = fromGrid * rectifierEfficiency;
      if (battery) batteryLoss = battery.apply(solarToBattery + fromGridDc, dischargeDc);
      loss =
        solarAc / inverterEfficiency -
        solarAc +
        (dischargeDc - discharge) +
        (fromGrid - fromGridDc);
    } else {
      solarAc = solarAvailable;
      fromGrid = clamp(out.batteryChargeFromGridKWh, input.batteryMaxChargeFromGridKWh - fromSolar);
      const charging = fromSolar + fromGrid > 0;
      discharge = charging ? 0 : clamp(out.batteryDischargeKWh, input.batteryMaxDischargeKWh);
      if (battery) batteryLoss = battery.apply(fromSolar + fromGrid, discharge);
      loss = solarAc / inverterEfficiency - solarAc;
    }
    // On the AC side, an AC-coupled battery's solar charge is just more AC drawn from the wiring.
    const batteryChargeAc = dcBattery ? fromGrid : fromSolar + fromGrid;
    const clipped = Math.max(0, solarDc - solarToBattery - solarAc / inverterEfficiency);
    const evChargingLoss = ev ? ev.apply(evCharge) : 0;
    // Hot water: any legionella cycle on the immersion heater, then an early top-up by the
    // heat pump into whatever room is left.
    let legionella = 0;
    let hotWaterTopUp = 0;
    if (tank) {
      if (legionellaForced || (out.runLegionella && input.legionellaDue))
        legionella = tank.runLegionella(step);
      hotWaterTopUp = clamp(
        out.hotWaterChargeKWh,
        Math.min(input.hotWaterMaxChargeKWh, tank.roomKWh() / hotWaterCop),
      );
      tank.apply(hotWaterTopUp * hotWaterCop);
    }
    // fixedLoad already holds a forced legionella step; add only what the cycle used beyond it.
    const legionellaBeyondFixed = legionella - (legionellaForced ? legionellaStepKWh : 0);
    const net =
      solarAc +
      discharge -
      fixedLoad -
      evCharge -
      batteryChargeAc -
      hotWaterTopUp -
      legionellaBeyondFixed;

    // 6. Record.
    solarKWh[step] = solarAc;
    solarGeneratedKWh[step] = solarDc;
    solarToBatteryKWh[step] = solarToBattery;
    solarClippedKWh[step] = clipped;
    conversionLossKWh[step] = loss;
    batteryLossKWh[step] = batteryLoss;
    evChargingLossKWh[step] = evChargingLoss;
    applianceLoadKWh[step] = appliance;
    heatingKWh[step] = heatingElectric;
    hotWaterKWh[step] = hotWaterElectric + hotWaterTopUp;
    heatDeliveredKWh[step] = heatDelivered + hotWaterTopUp * hotWaterCop;
    legionellaKWh[step] = legionella;
    evChargeKWh[step] = evCharge;
    batteryChargeKWh[step] = batteryChargeAc;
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

/** `value`, kept between 0 and `max`. */
function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(value, max));
}
