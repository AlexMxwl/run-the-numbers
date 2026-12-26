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
  importCostPence: number;
  exportCreditPence: number;
  standingChargePence: number;
  /** Import cost plus standing charge, minus export credit. */
  netCostPence: number;
  /** Emissions from grid imports. */
  carbonKg: number;
  /** The EV's part of the imports, with the price and carbon of the half-hours they were imported in. */
  evImportKWh: number;
  evImportCostPence: number;
  evImportCarbonKg: number;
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

/**
 * Electricity used that did not come from the grid: what the home's own
 * solar supplied, directly or through a battery however it is wired. Zero
 * when imports cover all of the use, as with a battery's losses or one
 * filled from the grid.
 */
export function selfSuppliedKWh(totals: PeriodTotals): number {
  return Math.max(0, consumptionKWh(totals) - totals.gridImportKWh);
}

/**
 * The EV's part of one half-hour's grid import, kWh. Everything drawing power
 * in the half-hour, a charging battery included, shares the import in
 * proportion to what it draws. Grid electricity that goes through the battery
 * is therefore the home's, whatever the battery later supplies.
 */
function evImport(record: SimulationRecord, step: number): number {
  const ev = record.evChargeKWh[step]!;
  if (ev === 0) return 0;
  const drawn =
    record.applianceLoadKWh[step]! +
    record.heatingKWh[step]! +
    record.hotWaterKWh[step]! +
    record.legionellaKWh[step]! +
    record.batteryChargeKWh[step]! +
    ev;
  return (ev / drawn) * record.gridImportKWh[step]!;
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
    importCostPence: 0,
    exportCreditPence: 0,
    standingChargePence: 0,
    netCostPence: 0,
    carbonKg: 0,
    evImportKWh: 0,
    evImportCostPence: 0,
    evImportCarbonKg: 0,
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
    month.importCostPence += imported * importPrice[step]!;
    month.exportCreditPence += exported * exportPrice[step]!;
    month.carbonKg += (imported * carbon[step]!) / 1000;
    const evImported = evImport(record, step);
    month.evImportKWh += evImported;
    month.evImportCostPence += evImported * importPrice[step]!;
    month.evImportCarbonKg += (evImported * carbon[step]!) / 1000;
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
