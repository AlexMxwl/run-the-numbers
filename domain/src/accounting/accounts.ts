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
  /** Solar sent straight into a DC-coupled battery, DC. */
  solarToBatteryKWh: number;
  gridImportKWh: number;
  gridExportKWh: number;
  /** The part of the exports that came from the battery, once the home's solar in that half-hour was all exported or used. */
  batteryExportKWh: number;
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
  /** Emissions from grid imports, less the credit for exports where there is one. */
  carbonKg: number;
  /**
   * The carbon that exports save, already taken off carbonKg. Zero as
   * accounted here, at the grid's average intensity: see marginalAccounts.
   */
  exportCarbonCreditKg: number;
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

/** Grid imports or exports in one band of a tariff's prices, month by month, January first. */
export interface PriceBand {
  /** The lowest price in the band. The same as the highest for a tariff with a few set prices. */
  readonly fromPencePerKWh: number;
  /** The top of the band, where the next one up starts. */
  readonly toPencePerKWh: number;
  readonly monthlyKWh: readonly number[];
  /** Paid for imports, or earned from exports. */
  readonly monthlyPence: readonly number[];
}

export interface Accounts {
  /** One entry per month, January first. */
  readonly monthly: readonly PeriodTotals[];
  readonly annual: PeriodTotals;
  /**
   * The imports in each band of the tariff's import prices, cheapest first, whether or
   * not the home imported in it. They add up to the import cost. A tariff with
   * a few set prices has a band for each, and one whose price changes every
   * half-hour has its range split into three. Empty for a tariff with one price.
   */
  readonly importBands: readonly PriceBand[];
  /** The exports in each band of its export prices, lowest first, in the same way. They add up to the export credit. */
  readonly exportBands: readonly PriceBand[];
}

/** Bands of equal width that a price changing every half-hour is split into: low, medium and high. */
const DYNAMIC_BANDS = 3;

/** A year's price bands, cheapest first, and which of them a price falls in. */
interface Banding {
  readonly bands: readonly Pick<PriceBand, "fromPencePerKWh" | "toPencePerKWh">[];
  readonly bandOf: (pencePerKWh: number) => number;
}

/** Adds up energy by the band of its price: call `add` for each half-hour. */
function bandTotals(prices: Float32Array) {
  const { bands, bandOf } = banding(prices);
  const months = () => Array.from({ length: 12 }, () => 0);
  const totals = bands.map((band) => ({
    ...band,
    monthlyKWh: months(),
    monthlyPence: months(),
  }));
  const add = (month: number, kWh: number, price: number) => {
    const band = totals[bandOf(price)];
    if (band === undefined) return;
    band.monthlyKWh[month]! += kWh;
    band.monthlyPence[month]! += kWh * price;
  };
  return { totals, add };
}

function banding(pencePerKWh: Float32Array): Banding {
  const prices = new Set<number>();
  for (const price of pencePerKWh) {
    prices.add(price);
    // More than a daily pattern of half-hours can have, so the price is dynamic.
    if (prices.size > STEPS_PER_DAY) return dynamicBanding(pencePerKWh);
  }
  if (prices.size < 2) return { bands: [], bandOf: () => -1 };
  const sorted = [...prices].sort((a, b) => a - b);
  const index = new Map(sorted.map((price, band) => [price, band]));
  return {
    bands: sorted.map((price) => ({ fromPencePerKWh: price, toPencePerKWh: price })),
    bandOf: (price) => index.get(price)!,
  };
}

/** From the year's lowest price to its highest, in equal steps of price. */
function dynamicBanding(pencePerKWh: Float32Array): Banding {
  let lowest = Infinity;
  let highest = -Infinity;
  for (const price of pencePerKWh) {
    if (price < lowest) lowest = price;
    if (price > highest) highest = price;
  }
  const width = (highest - lowest) / DYNAMIC_BANDS;
  return {
    bands: Array.from({ length: DYNAMIC_BANDS }, (_, band) => ({
      fromPencePerKWh: lowest + band * width,
      toPencePerKWh: lowest + (band + 1) * width,
    })),
    bandOf: (price) => Math.min(DYNAMIC_BANDS - 1, Math.floor((price - lowest) / width)),
  };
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

/** What the solar panels supplied: to the home's AC wiring, and straight into a DC-coupled battery. */
export function solarSuppliedKWh(totals: PeriodTotals): number {
  return totals.solarKWh + totals.solarToBatteryKWh;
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
    solarToBatteryKWh: 0,
    gridImportKWh: 0,
    gridExportKWh: 0,
    batteryExportKWh: 0,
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
    exportCarbonCreditKg: 0,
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
  const importBands = bandTotals(importPrice);
  const exportBands = bandTotals(exportPrice);
  const solarShare = solarShareOfLoads(record, conditions.steps);

  for (let step = 0; step < conditions.steps; step++) {
    const month = monthly[months[step]!]!;
    const imported = record.gridImportKWh[step]!;
    const exported = record.gridExportKWh[step]!;
    const solar = record.solarKWh[step]!;
    month.solarKWh += solar;
    month.selfConsumedSolarKWh += Math.max(0, solar - exported);
    month.solarToBatteryKWh += record.solarToBatteryKWh[step]!;
    month.gridImportKWh += imported;
    month.gridExportKWh += exported;
    month.batteryExportKWh += Math.max(0, exported - solar);
    month.solarCurtailedKWh += record.solarCurtailedKWh[step]!;
    month.gridImportOverLimitKWh += record.gridImportOverLimitKWh[step]!;
    month.applianceLoadKWh += record.applianceLoadKWh[step]!;
    month.heatingKWh += record.heatingKWh[step]!;
    month.hotWaterKWh += record.hotWaterKWh[step]!;
    month.legionellaKWh += record.legionellaKWh[step]!;
    month.evKWh += record.evChargeKWh[step]!;
    const solarPart = solarShare[step]!;
    month.applianceSelfSuppliedKWh += record.applianceLoadKWh[step]! * solarPart;
    month.heatingSelfSuppliedKWh +=
      (record.heatingKWh[step]! + record.hotWaterKWh[step]! + record.legionellaKWh[step]!) *
      solarPart;
    month.evSelfSuppliedKWh += record.evChargeKWh[step]! * solarPart;
    month.heatDeliveredKWh += record.heatDeliveredKWh[step]!;
    month.heatSelfSuppliedKWh += record.heatDeliveredKWh[step]! * solarPart;
    month.importCostPence += imported * importPrice[step]!;
    importBands.add(months[step]!, imported, importPrice[step]!);
    exportBands.add(months[step]!, exported, exportPrice[step]!);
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
  return { monthly, annual, importBands: importBands.totals, exportBands: exportBands.totals };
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
