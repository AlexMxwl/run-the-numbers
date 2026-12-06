import { STEPS_PER_DAY } from "@rtn/domain";

/** Prices for every step of the year. */
export interface Tariff {
  readonly name: string;
  /** Price paid for imported electricity, pence/kWh. */
  readonly importPencePerKWh: Float32Array;
  /** Price received for exported electricity, pence/kWh. */
  readonly exportPencePerKWh: Float32Array;
  /** Fixed daily charge, pence/day. */
  readonly standingChargePencePerDay: number;
}

export interface FlatTariffParams {
  readonly importPencePerKWh: number;
  readonly exportPencePerKWh: number;
  readonly standingChargePencePerDay: number;
}

export interface TimeOfUseTariffParams {
  /** Price inside the cheap window, pence/kWh. */
  readonly offPeakPencePerKWh: number;
  /** Price outside the cheap window, pence/kWh. */
  readonly peakPencePerKWh: number;
  /** First half-hour slot of the cheap window (0 = 00:00, 47 = 23:30). */
  readonly offPeakStartSlot: number;
  /** Number of half-hour slots in the cheap window; it may run past midnight. */
  readonly offPeakSlots: number;
  readonly exportPencePerKWh: number;
  readonly standingChargePencePerDay: number;
}

export interface DynamicTariffParams {
  /** Annual mean import price, pence/kWh. */
  readonly meanImportPencePerKWh: number;
  /** Extra price in the 16:00 to 19:00 peak, before scaling to the mean, pence/kWh. */
  readonly peakAdderPencePerKWh: number;
  /** First and last-plus-one half-hour slots of the peak (32 = 16:00, 38 = 19:00). */
  readonly peakStartSlot: number;
  readonly peakEndSlot: number;
  /** Lowest allowed import price, pence/kWh. Dynamic prices can go negative. */
  readonly minImportPencePerKWh: number;
  /** Export price as a share of the import price, 0 to 1. Never below zero. */
  readonly exportShareOfImport: number;
  readonly standingChargePencePerDay: number;
}

/** One price all year round. */
export function flatTariff(steps: number, params: FlatTariffParams): Tariff {
  return {
    name: "Flat",
    importPencePerKWh: new Float32Array(steps).fill(params.importPencePerKWh),
    exportPencePerKWh: new Float32Array(steps).fill(params.exportPencePerKWh),
    standingChargePencePerDay: params.standingChargePencePerDay,
  };
}

/** A cheap window at the same time every night, and one price for the rest of the day. */
export function timeOfUseTariff(steps: number, params: TimeOfUseTariffParams): Tariff {
  const importPencePerKWh = new Float32Array(steps);
  for (let t = 0; t < steps; t++) {
    const slot = t % STEPS_PER_DAY;
    const intoWindow = (slot - params.offPeakStartSlot + STEPS_PER_DAY) % STEPS_PER_DAY;
    importPencePerKWh[t] =
      intoWindow < params.offPeakSlots ? params.offPeakPencePerKWh : params.peakPencePerKWh;
  }
  return {
    name: "Time of use",
    importPencePerKWh,
    exportPencePerKWh: new Float32Array(steps).fill(params.exportPencePerKWh),
    standingChargePencePerDay: params.standingChargePencePerDay,
  };
}

/**
 * A half-hourly price that follows the grid: it rises and falls with carbon
 * intensity (a stand-in for wholesale prices, which move with gas
 * generation) and adds an early-evening peak, then is scaled so the annual
 * mean matches `meanImportPencePerKWh`.
 */
export function dynamicTariff(carbonGPerKWh: Float32Array, params: DynamicTariffParams): Tariff {
  const steps = carbonGPerKWh.length;
  let carbonSum = 0;
  for (let t = 0; t < steps; t++) carbonSum += carbonGPerKWh[t]!;
  const carbonMean = carbonSum / steps;

  const importPencePerKWh = new Float32Array(steps);
  let rawSum = 0;
  for (let t = 0; t < steps; t++) {
    const slot = t % STEPS_PER_DAY;
    const peak =
      slot >= params.peakStartSlot && slot < params.peakEndSlot ? params.peakAdderPencePerKWh : 0;
    const raw = (params.meanImportPencePerKWh * carbonGPerKWh[t]!) / carbonMean + peak;
    importPencePerKWh[t] = raw;
    rawSum += raw;
  }

  const scale = (params.meanImportPencePerKWh * steps) / rawSum;
  const exportPencePerKWh = new Float32Array(steps);
  for (let t = 0; t < steps; t++) {
    const price = Math.max(params.minImportPencePerKWh, importPencePerKWh[t]! * scale);
    importPencePerKWh[t] = price;
    exportPencePerKWh[t] = Math.max(0, price * params.exportShareOfImport);
  }

  return {
    name: "Dynamic",
    importPencePerKWh,
    exportPencePerKWh,
    standingChargePencePerDay: params.standingChargePencePerDay,
  };
}
