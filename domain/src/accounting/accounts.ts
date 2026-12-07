import type { Conditions } from "#src/shared/conditions.ts";
import { STEPS_PER_DAY, monthOfStep } from "#src/shared/time.ts";
import type { SimulationRecord } from "#src/simulation/engine.ts";

/** Totals for a month or a year. Energies in kWh, money in pence, carbon in kgCO2e. */
export interface PeriodTotals {
  solarKWh: number;
  /** Solar used in the home or stored, rather than exported. */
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
}

export interface Accounts {
  /** One entry per month, January first. */
  readonly monthly: readonly PeriodTotals[];
  readonly annual: PeriodTotals;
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
