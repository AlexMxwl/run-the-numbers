/**
 * Shape a run's monthly totals into the rows each chart draws: one row per
 * month, money in pounds, energy in kWh, carbon in kgCO2e.
 */
import type { Accounts } from "@rtn/domain";
import { MONTH_NAMES, penceToPounds } from "#src/format.ts";

export interface CostRow {
  readonly month: string;
  readonly importCost: number;
  readonly standingCharge: number;
  /** Negative: credit is drawn below zero. */
  readonly exportCredit: number;
  readonly netCost: number;
}

export interface EnergyRow {
  readonly month: string;
  readonly applianceLoad: number;
  readonly heating: number;
  readonly hotWater: number;
  readonly ev: number;
  /** Solar used in the home or stored in the battery. */
  readonly solarSelfUsed: number;
  readonly solarExported: number;
}

export interface CarbonRow {
  readonly month: string;
  readonly carbon: number;
}

export function costByMonth(accounts: Accounts): CostRow[] {
  return accounts.monthly.map((totals, monthIndex) => ({
    month: MONTH_NAMES[monthIndex]!,
    importCost: penceToPounds(totals.importCostPence),
    standingCharge: penceToPounds(totals.standingChargePence),
    exportCredit: -penceToPounds(totals.exportCreditPence),
    netCost: penceToPounds(totals.netCostPence),
  }));
}

export function energyByMonth(accounts: Accounts): EnergyRow[] {
  return accounts.monthly.map((totals, monthIndex) => ({
    month: MONTH_NAMES[monthIndex]!,
    applianceLoad: totals.applianceLoadKWh,
    heating: totals.heatingKWh,
    hotWater: totals.hotWaterKWh + totals.legionellaKWh,
    ev: totals.evKWh,
    solarSelfUsed: totals.selfConsumedSolarKWh,
    solarExported: totals.gridExportKWh,
  }));
}

export function carbonByMonth(accounts: Accounts): CarbonRow[] {
  return accounts.monthly.map((totals, monthIndex) => ({
    month: MONTH_NAMES[monthIndex]!,
    carbon: totals.carbonKg,
  }));
}
