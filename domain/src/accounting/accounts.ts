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
  /**
   * The part of the imports for heating and hot water, the immersion heater
   * included, with the price and carbon of the half-hours they were imported in.
   */
  heatImportKWh: number;
  heatImportCostPence: number;
  heatImportCarbonKg: number;
  /** The part of the imports that went into the battery. */
  batteryImportKWh: number;
  /** The EV's part of the imports, with the price and carbon of the half-hours they were imported in. */
  evImportKWh: number;
  evImportCostPence: number;
  evImportCarbonKg: number;
}

/** Grid imports at one of a tariff's prices, month by month, January first. */
export interface PriceBand {
  readonly pencePerKWh: number;
  readonly monthlyImportKWh: readonly number[];
  readonly monthlyCostPence: readonly number[];
}

export interface Accounts {
  /** One entry per month, January first. */
  readonly monthly: readonly PeriodTotals[];
  readonly annual: PeriodTotals;
  /**
   * The imports at each of the tariff's prices, cheapest first, whether or not
   * the home imported at it. They add up to the import cost. Empty for a
   * tariff with one price, or with one that changes every half-hour.
   */
  readonly priceBands: readonly PriceBand[];
}

/**
 * A tariff's different import prices, cheapest first. Empty if there is only
 * one, or more than a daily pattern of half-hours can have.
 */
function bandPrices(importPencePerKWh: Float32Array): number[] {
  const prices = new Set<number>();
  for (const price of importPencePerKWh) {
    prices.add(price);
    if (prices.size > STEPS_PER_DAY) return [];
  }
  return prices.size < 2 ? [] : [...prices].sort((a, b) => a - b);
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
 * The share of what is drawn in one half-hour that comes from the grid, 0 to
 * 1. Everything drawing power, a charging battery included, shares the import
 * in proportion to what it draws. Grid electricity that goes through the
 * battery is therefore the battery's when it is stored, whatever the battery
 * later supplies.
 */
function importedShare(record: SimulationRecord, step: number): number {
  const drawn =
    record.applianceLoadKWh[step]! +
    record.heatingKWh[step]! +
    record.hotWaterKWh[step]! +
    record.legionellaKWh[step]! +
    record.batteryChargeKWh[step]! +
    record.evChargeKWh[step]!;
  return drawn > 0 ? record.gridImportKWh[step]! / drawn : 0;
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
    heatImportKWh: 0,
    heatImportCostPence: 0,
    heatImportCarbonKg: 0,
    batteryImportKWh: 0,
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
  const noMonths = () => Array.from({ length: 12 }, () => 0);
  const priceBands = bandPrices(importPrice).map((pencePerKWh) => ({
    pencePerKWh,
    monthlyImportKWh: noMonths(),
    monthlyCostPence: noMonths(),
  }));
  const bandAt = new Map(priceBands.map((band) => [band.pencePerKWh, band]));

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
    const band = bandAt.get(importPrice[step]!);
    if (band !== undefined) {
      band.monthlyImportKWh[months[step]!]! += imported;
      band.monthlyCostPence[months[step]!]! += imported * importPrice[step]!;
    }
    month.exportCreditPence += exported * exportPrice[step]!;
    month.carbonKg += (imported * carbon[step]!) / 1000;
    const share = importedShare(record, step);
    const heatImported =
      share * (record.heatingKWh[step]! + record.hotWaterKWh[step]! + record.legionellaKWh[step]!);
    month.heatImportKWh += heatImported;
    month.heatImportCostPence += heatImported * importPrice[step]!;
    month.heatImportCarbonKg += (heatImported * carbon[step]!) / 1000;
    month.batteryImportKWh += share * record.batteryChargeKWh[step]!;
    const evImported = share * record.evChargeKWh[step]!;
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
  return { monthly, annual, priceBands };
}
