import type { Conditions } from "#src/shared/conditions.ts";
import { STEPS_PER_DAY, monthOfStep } from "#src/shared/time.ts";
import type { SimulationRecord } from "#src/simulation/engine.ts";

/** Totals for a month or a year. Energies in kWh, money in pence, carbon in kgCO2e. */
export interface PeriodTotals {
  solarKWh: number;
  /**
   * Solar reaching the home's AC wiring and not exported. Leaves out solar
   * stored in a DC-coupled battery, which reaches the wiring only later, as
   * battery discharge: see selfSuppliedKWh for what the home's own solar supplied.
   */
  selfConsumedSolarKWh: number;
  gridImportKWh: number;
  gridExportKWh: number;
  /** Solar not used because exporting it would exceed the export limit, DC. */
  solarCurtailedKWh: number;
  /** Import above the connection's limit, needed to meet fixed loads. */
  gridImportOverLimitKWh: number;
  applianceLoadKWh: number;
  heatingKWh: number;
  hotWaterKWh: number;
  /** Immersion heater electricity for legionella cycles. */
  legionellaKWh: number;
  evKWh: number;
  /**
   * The part of each load's electricity the home's own solar supplied,
   * directly or through the battery: see solarShareOfLoads. Appliances,
   * the heat pump and immersion heater, and the EV's charging.
   */
  applianceSelfSuppliedKWh: number;
  heatingSelfSuppliedKWh: number;
  evSelfSuppliedKWh: number;
  /** Heat the heat pump delivered, space heating plus hot water. */
  heatDeliveredKWh: number;
  /**
   * The part of that heat the home's own solar supplied: each step's heat in
   * the same share as the electricity that drove it, ambient heat included.
   */
  heatSelfSuppliedKWh: number;
  importCostPence: number;
  exportCreditPence: number;
  standingChargePence: number;
  /** Import cost plus standing charge, minus export credit. */
  netCostPence: number;
  /** Emissions from grid imports. */
  carbonKg: number;
}

export interface Accounts {
  /** One entry per month, January first. */
  readonly monthly: readonly PeriodTotals[];
  readonly annual: PeriodTotals;
}

/** Electricity the home and its EV used in a period, whatever its source. */
export function consumptionKWh(totals: PeriodTotals): number {
  return (
    totals.applianceLoadKWh +
    totals.heatingKWh +
    totals.hotWaterKWh +
    totals.legionellaKWh +
    totals.evKWh
  );
}

/** Electricity for heating: the heat pump, and the immersion heater's legionella cycles. */
export function heatingElectricityKWh(totals: PeriodTotals): number {
  return totals.heatingKWh + totals.hotWaterKWh + totals.legionellaKWh;
}

/**
 * Electricity used that did not come from the grid: what the home's own
 * solar supplied, directly or through a battery however it is wired.
 */
export function selfSuppliedKWh(totals: PeriodTotals): number {
  return totals.applianceSelfSuppliedKWh + totals.heatingSelfSuppliedKWh + totals.evSelfSuppliedKWh;
}

function emptyTotals(): PeriodTotals {
  return {
    solarKWh: 0,
    selfConsumedSolarKWh: 0,
    gridImportKWh: 0,
    gridExportKWh: 0,
    solarCurtailedKWh: 0,
    gridImportOverLimitKWh: 0,
    applianceLoadKWh: 0,
    heatingKWh: 0,
    hotWaterKWh: 0,
    legionellaKWh: 0,
    evKWh: 0,
    applianceSelfSuppliedKWh: 0,
    heatingSelfSuppliedKWh: 0,
    evSelfSuppliedKWh: 0,
    heatDeliveredKWh: 0,
    heatSelfSuppliedKWh: 0,
    importCostPence: 0,
    exportCreditPence: 0,
    standingChargePence: 0,
    netCostPence: 0,
    carbonKg: 0,
  };
}

const KEYS = Object.keys(emptyTotals()) as (keyof PeriodTotals)[];

/**
 * Roll a run's half-hourly record up into monthly and annual cost, energy
 * and carbon. Runs after the engine loop, so the loop does no bookkeeping.
 */
export function account(record: SimulationRecord, conditions: Conditions): Accounts {
  const months = monthOfStep(conditions.year);
  const monthly = Array.from({ length: 12 }, emptyTotals);
  const importPrice = conditions.importPencePerKWh;
  const exportPrice = conditions.exportPencePerKWh;
  const carbon = conditions.carbonGPerKWh;
  const solarShare = solarShareOfLoads(record, conditions.steps);

  for (let step = 0; step < conditions.steps; step++) {
    const month = monthly[months[step]!]!;
    const imported = record.gridImportKWh[step]!;
    const exported = record.gridExportKWh[step]!;
    const solar = record.solarKWh[step]!;
    month.solarKWh += solar;
    month.selfConsumedSolarKWh += Math.max(0, solar - exported);
    month.gridImportKWh += imported;
    month.gridExportKWh += exported;
    month.solarCurtailedKWh += record.solarCurtailedKWh[step]!;
    month.gridImportOverLimitKWh += record.gridImportOverLimitKWh[step]!;
    month.applianceLoadKWh += record.applianceLoadKWh[step]!;
    month.heatingKWh += record.heatingKWh[step]!;
    month.hotWaterKWh += record.hotWaterKWh[step]!;
    month.legionellaKWh += record.legionellaKWh[step]!;
    month.evKWh += record.evChargeKWh[step]!;
    const share = solarShare[step]!;
    month.applianceSelfSuppliedKWh += record.applianceLoadKWh[step]! * share;
    month.heatingSelfSuppliedKWh +=
      (record.heatingKWh[step]! + record.hotWaterKWh[step]! + record.legionellaKWh[step]!) * share;
    month.evSelfSuppliedKWh += record.evChargeKWh[step]! * share;
    month.heatDeliveredKWh += record.heatDeliveredKWh[step]!;
    month.heatSelfSuppliedKWh += record.heatDeliveredKWh[step]! * share;
    month.importCostPence += imported * importPrice[step]!;
    month.exportCreditPence += exported * exportPrice[step]!;
    month.carbonKg += (imported * carbon[step]!) / 1000;
    if (step % STEPS_PER_DAY === 0)
      month.standingChargePence += conditions.standingChargePencePerDay;
  }

  const annual = emptyTotals();
  for (const month of monthly) {
    month.netCostPence =
      month.importCostPence + month.standingChargePence - month.exportCreditPence;
    for (const key of KEYS) annual[key] += month[key];
  }
  return { monthly, annual };
}

/**
 * The share of each step's load that the home's own solar supplied, 0 to 1.
 * Every load in a step gets the same share. Solar serves the loads first,
 * then the battery's discharge, then the grid; solar left over charges the
 * battery before any grid charging does, and the rest is exported.
 *
 * The battery's charge carries the solar share it went in with, so energy
 * stored from the grid, at night on a cheap rate say, does not count as the
 * home's own when it comes back out. The share is tracked from the charge
 * flows and the stored energy at the end of each step, above the least the
 * battery holds all year: its reserve, which never comes out, so it does not
 * dilute the share. Whatever is stored when the year starts counts as the grid's.
 */
export function solarShareOfLoads(record: SimulationRecord, steps: number): Float32Array {
  const shares = new Float32Array(steps);
  let reserve = Number.POSITIVE_INFINITY;
  for (let step = 0; step < steps; step++)
    reserve = Math.min(reserve, record.batteryStoredKWh[step]!);
  if (!Number.isFinite(reserve)) reserve = 0;
  let stored = 0;
  // The solar share of the energy now in the battery.
  let batterySolar = 0;
  for (let step = 0; step < steps; step++) {
    const load =
      record.applianceLoadKWh[step]! +
      record.heatingKWh[step]! +
      record.hotWaterKWh[step]! +
      record.legionellaKWh[step]! +
      record.evChargeKWh[step]!;
    const solar = record.solarKWh[step]!;
    const solarToLoad = Math.min(solar, load);
    const dischargeToLoad = Math.min(record.batteryDischargeKWh[step]!, load - solarToLoad);
    shares[step] = load > 0 ? (solarToLoad + dischargeToLoad * batterySolar) / load : 0;

    // Charging: an AC charge takes spare solar first, and a DC battery takes solar straight from the panels.
    const acCharge = record.batteryChargeKWh[step]!;
    const dcSolar = record.solarToBatteryKWh[step]!;
    const chargeIn = acCharge + dcSolar;
    const now = record.batteryStoredKWh[step]! - reserve;
    if (chargeIn > 0 && now > 0) {
      const solarIn = Math.min(acCharge, solar - solarToLoad) + dcSolar;
      const added = Math.max(0, now - stored);
      batterySolar = Math.min(
        1,
        Math.max(0, (batterySolar * (now - added) + added * (solarIn / chargeIn)) / now),
      );
    }
    stored = now;
  }
  return shares;
}
