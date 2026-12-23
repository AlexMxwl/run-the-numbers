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

/** One rate in a time-of-use tariff. */
export interface TimeOfUseBand {
  /** Time the rate starts each day, "HH:MM" on a half-hour boundary. It runs until the next band starts. */
  readonly start: string;
  /** Import price while the band applies, pence/kWh. */
  readonly pencePerKWh: number;
}

export interface TimeOfUseTariffParams {
  /**
   * The day's rates, as many as the tariff has. Each band runs from its start
   * time until the next band's start, and the last band wraps past midnight
   * to the first, so every half-hour of the day has exactly one rate. Order
   * does not matter.
   */
  readonly bands: readonly TimeOfUseBand[];
  readonly exportPencePerKWh: number;
  readonly standingChargePencePerDay: number;
}

/**
 * A time-of-use tariff that also pays a different export price by time of
 * day, as Octopus Flux does. The export bands work like the import bands,
 * with the export price in each band's `pencePerKWh`.
 */
export interface BandedExportTariffParams {
  readonly bands: readonly TimeOfUseBand[];
  readonly exportBands: readonly TimeOfUseBand[];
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

/**
 * A tariff's rates as observed, each scaled by the ratio of a price cap to
 * the cap they were observed under. A tariff observed in another region or
 * quarter is so compared on that cap's prices. Rounded to 0.1p in the cautious
 * direction: up for what the home pays, down for what it is paid.
 */
export function scaleToCap(
  observed: readonly TimeOfUseBand[],
  observedCapPencePerKWh: number,
  capPencePerKWh: number,
  rounded: "up" | "down",
): TimeOfUseBand[] {
  const round = rounded === "up" ? Math.ceil : Math.floor;
  return observed.map(({ start, pencePerKWh }) => {
    const tenths = (pencePerKWh / observedCapPencePerKWh) * capPencePerKWh * 10;
    // Floating point can put an exact tenth just off it: that needs no rounding.
    return { start, pencePerKWh: round(Number(tenths.toFixed(6))) / 10 };
  });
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

/** Half-hour slot of the day (0 = 00:00, 47 = 23:30) for an "HH:MM" time on a half-hour boundary. */
export function slotOfTime(time: string): number {
  const match = /^([01]\d|2[0-3]):(00|30)$/.exec(time);
  if (!match)
    throw new RangeError(`Expected a time like "07:30" on a half-hour boundary, got "${time}"`);
  return Number(match[1]) * 2 + (match[2] === "30" ? 1 : 0);
}

/**
 * The import price for each half-hour slot of a day (48 values) from a list
 * of time-of-use bands.
 */
export function dailyRates(bands: readonly TimeOfUseBand[]): Float32Array {
  if (bands.length === 0) throw new RangeError("A time-of-use tariff needs at least one band");
  const starts = bands
    .map((band) => ({ slot: slotOfTime(band.start), pencePerKWh: band.pencePerKWh }))
    .sort((a, b) => a.slot - b.slot);
  for (let i = 1; i < starts.length; i++) {
    if (starts[i]!.slot === starts[i - 1]!.slot) {
      throw new RangeError(
        `Two time-of-use bands start at the same time (slot ${starts[i]!.slot})`,
      );
    }
  }

  const rates = new Float32Array(STEPS_PER_DAY);
  // Slots before the first start belong to the last band, which wraps past midnight.
  let price = starts.at(-1)!.pencePerKWh;
  let next = 0;
  for (let slot = 0; slot < STEPS_PER_DAY; slot++) {
    while (next < starts.length && starts[next]!.slot === slot) price = starts[next++]!.pencePerKWh;
    rates[slot] = price;
  }
  return rates;
}

/** A day's 48 rates repeated over every step of the year. */
function repeatDaily(steps: number, rates: Float32Array): Float32Array {
  const series = new Float32Array(steps);
  for (let step = 0; step < steps; step++) series[step] = rates[step % STEPS_PER_DAY]!;
  return series;
}

/**
 * The same daily pattern of rates every day, with any number of bands.
 * Export is paid at one price, or by its own bands when the tariff has them.
 */
export function timeOfUseTariff(
  steps: number,
  params: TimeOfUseTariffParams | BandedExportTariffParams,
  name = "Time of use",
): Tariff {
  return {
    name,
    importPencePerKWh: repeatDaily(steps, dailyRates(params.bands)),
    exportPencePerKWh:
      "exportBands" in params
        ? repeatDaily(steps, dailyRates(params.exportBands))
        : new Float32Array(steps).fill(params.exportPencePerKWh),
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
  for (let step = 0; step < steps; step++) carbonSum += carbonGPerKWh[step]!;
  const carbonMean = carbonSum / steps;

  const importPencePerKWh = new Float32Array(steps);
  let rawSum = 0;
  for (let step = 0; step < steps; step++) {
    const slot = step % STEPS_PER_DAY;
    const peak =
      slot >= params.peakStartSlot && slot < params.peakEndSlot ? params.peakAdderPencePerKWh : 0;
    const raw = (params.meanImportPencePerKWh * carbonGPerKWh[step]!) / carbonMean + peak;
    importPencePerKWh[step] = raw;
    rawSum += raw;
  }

  const scale = (params.meanImportPencePerKWh * steps) / rawSum;
  const exportPencePerKWh = new Float32Array(steps);
  for (let step = 0; step < steps; step++) {
    const price = Math.max(params.minImportPencePerKWh, importPencePerKWh[step]! * scale);
    importPencePerKWh[step] = price;
    exportPencePerKWh[step] = Math.max(0, price * params.exportShareOfImport);
  }

  return {
    name: "Dynamic",
    importPencePerKWh,
    exportPencePerKWh,
    standingChargePencePerDay: params.standingChargePencePerDay,
  };
}
