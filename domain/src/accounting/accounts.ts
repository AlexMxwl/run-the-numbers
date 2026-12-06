import type { Conditions } from "../shared/conditions.ts";
import { STEPS_PER_DAY, monthOfStep } from "../shared/time.ts";
import type { SimulationRecord } from "../simulation/engine.ts";

/** Totals for a month or a year. Energies in kWh, money in pence, carbon in kgCO2. */
export interface PeriodTotals {
  solarKWh: number;
  /** Solar used in the home or stored, rather than exported. */
  selfConsumedSolarKWh: number;
  gridImportKWh: number;
  gridExportKWh: number;
  baseLoadKWh: number;
  heatingKWh: number;
  hotWaterKWh: number;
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
    baseLoadKWh: 0,
    heatingKWh: 0,
    hotWaterKWh: 0,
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

  for (let t = 0; t < conditions.steps; t++) {
    const m = monthly[months[t]!]!;
    const imported = record.gridImportKWh[t]!;
    const exported = record.gridExportKWh[t]!;
    const solar = record.solarKWh[t]!;
    m.solarKWh += solar;
    m.selfConsumedSolarKWh += Math.max(0, solar - exported);
    m.gridImportKWh += imported;
    m.gridExportKWh += exported;
    m.baseLoadKWh += record.baseLoadKWh[t]!;
    m.heatingKWh += record.heatingKWh[t]!;
    m.hotWaterKWh += record.hotWaterKWh[t]!;
    m.evKWh += record.evChargeKWh[t]!;
    m.importCostPence += imported * importPrice[t]!;
    m.exportCreditPence += exported * exportPrice[t]!;
    m.carbonKg += (imported * carbon[t]!) / 1000;
    if (t % STEPS_PER_DAY === 0) m.standingChargePence += conditions.standingChargePencePerDay;
  }

  const annual = emptyTotals();
  for (const m of monthly) {
    m.netCostPence = m.importCostPence + m.standingChargePence - m.exportCreditPence;
    for (const key of KEYS) annual[key] += m[key];
  }
  return { monthly, annual };
}
