import { STEP_HOURS, STEPS_PER_DAY } from "../../shared/time.ts";

export interface HotWaterParams {
  /** Cylinder volume, litres. */
  readonly volumeLitres: number;
  /** Stored water temperature, °C. */
  readonly setpointC: number;
  /** Mains water temperature, °C. */
  readonly coldWaterC: number;
  /** Heat drawn off as hot water per day, kWh. */
  readonly dailyUseKWh: number;
  /** Heat lost from the cylinder per day, kWh. */
  readonly standingLossKWhPerDay: number;
  /** Reheat when stored energy falls below this share of full, 0 to 1. */
  readonly reheatBelowFraction: number;
}

/** Specific heat of water, kWh per litre per K. */
const KWH_PER_LITRE_K = 4.186 / 3600;

/** Share of daily hot water use in each half-hour slot: a morning and an evening peak. */
const USE_PROFILE = (() => {
  const profile = new Float32Array(STEPS_PER_DAY);
  const morning = [14, 15, 16]; // 07:00 to 08:30
  const evening = [38, 39, 40, 41]; // 19:00 to 21:00
  for (const slot of morning) profile[slot] = 0.5 / morning.length;
  for (const slot of evening) profile[slot] = 0.5 / evening.length;
  return profile;
})();

/**
 * A hot water cylinder, tracked as stored energy above mains temperature. Hot
 * water use and standing losses drain it; the heater tops it back up to full
 * once it falls below the reheat threshold.
 */
export class HotWaterTank {
  readonly capacityKWh: number;
  /** Stored energy above mains temperature, kWh. */
  storedKWh: number;
  /** Hot water asked for while the tank was empty, kWh. Should stay near zero. */
  unmetKWh = 0;
  private reheating = false;
  private readonly lossPerStepKWh: number;

  private readonly params: HotWaterParams;

  constructor(params: HotWaterParams) {
    this.params = params;
    this.capacityKWh =
      params.volumeLitres * KWH_PER_LITRE_K * (params.setpointC - params.coldWaterC);
    this.storedKWh = this.capacityKWh;
    this.lossPerStepKWh = (params.standingLossKWhPerDay / 24) * STEP_HOURS;
  }

  /** Remove this step's hot water use and standing loss. */
  draw(slot: number): void {
    const wanted = this.params.dailyUseKWh * USE_PROFILE[slot]! + this.lossPerStepKWh;
    const drawn = Math.min(wanted, this.storedKWh);
    this.storedKWh -= drawn;
    this.unmetKWh += wanted - drawn;
  }

  /** Heat the tank wants this step, kWh, up to `maxKWh`. */
  heatWantedKWh(maxKWh: number): number {
    if (this.storedKWh < this.capacityKWh * this.params.reheatBelowFraction) this.reheating = true;
    if (!this.reheating) return 0;
    return Math.min(maxKWh, this.capacityKWh - this.storedKWh);
  }

  apply(heatKWh: number): void {
    this.storedKWh += heatKWh;
    if (this.storedKWh >= this.capacityKWh - 1e-9) this.reheating = false;
  }
}
