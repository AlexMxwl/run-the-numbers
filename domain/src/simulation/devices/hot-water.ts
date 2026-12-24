import { STEP_HOURS, STEPS_PER_DAY } from "#src/shared/time.ts";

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
  /** Reheat when the cylinder, averaged from top to bottom, falls below this temperature, °C. */
  readonly reheatBelowTemperatureC: number;
  /**
   * Temperature the whole cylinder is raised to in a legionella (pasteurisation) cycle, °C.
   * Heat pumps rarely reach it efficiently, so the cycle uses the immersion heater.
   */
  readonly legionellaTemperatureC: number;
  /** Most days between legionella cycles. 0 turns the cycle off. */
  readonly legionellaIntervalDays: number;
  /** Immersion heater power, kW. */
  readonly immersionKW: number;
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
 * water use and standing losses drain it.
 *
 * Reheating comes in three kinds:
 * - Required: once it falls below the reheat temperature, the heat pump tops it
 *   back up to full, whatever the strategy wants. This keeps hot water available.
 * - Top-up: above that temperature, a strategy may choose to fill it early, for
 *   example with spare solar or in cheap hours.
 * - Legionella cycle: every so often the immersion heater raises the whole
 *   cylinder to the legionella temperature. A strategy may schedule it at any
 *   time in the last day before it is due; if it has not, it is started just
 *   in time to finish by the deadline.
 */
export class HotWaterTank {
  readonly capacityKWh: number;
  /** Stored energy above mains temperature, kWh. */
  storedKWh: number;
  /** Hot water asked for while the tank was empty, kWh. Should stay near zero. */
  unmetKWh = 0;
  private reheating = false;
  private readonly lossPerStepKWh: number;
  /** Stored energy below which a required reheat starts, kWh. */
  readonly reheatBelowKWh: number;
  /** Heat to raise a full cylinder from its setpoint to the legionella temperature, kWh. */
  readonly legionellaBoostKWh: number;
  /** Most heat the immersion heater can add in one step, kWh. */
  readonly immersionStepKWh: number;
  /** Step by which the next legionella cycle must finish. Infinity when the cycle is off. */
  legionellaDueStep: number;
  /** True while a legionella cycle has started but not yet finished. */
  legionellaRunning = false;
  private readonly legionellaIntervalSteps: number;

  private readonly params: HotWaterParams;

  constructor(params: HotWaterParams) {
    this.params = params;
    this.capacityKWh =
      params.volumeLitres * KWH_PER_LITRE_K * (params.setpointC - params.coldWaterC);
    this.storedKWh = this.capacityKWh;
    this.reheatBelowKWh =
      params.volumeLitres * KWH_PER_LITRE_K * (params.reheatBelowTemperatureC - params.coldWaterC);
    this.lossPerStepKWh = (params.standingLossKWhPerDay / 24) * STEP_HOURS;
    this.legionellaBoostKWh =
      params.volumeLitres *
      KWH_PER_LITRE_K *
      Math.max(0, params.legionellaTemperatureC - params.setpointC);
    // Energy = power × time: kW × hours per step = kWh per step.
    this.immersionStepKWh = params.immersionKW * STEP_HOURS;
    this.legionellaIntervalSteps =
      params.legionellaIntervalDays > 0 ? params.legionellaIntervalDays * STEPS_PER_DAY : Infinity;
    this.legionellaDueStep = this.legionellaIntervalSteps;
  }

  /** Remove this step's hot water use and standing loss. */
  draw(slot: number): void {
    const wanted = this.params.dailyUseKWh * USE_PROFILE[slot]! + this.lossPerStepKWh;
    const drawn = Math.min(wanted, this.storedKWh);
    this.storedKWh -= drawn;
    this.unmetKWh += wanted - drawn;
  }

  /**
   * Heat the tank must have this step to keep hot water available, kWh, up to `maxKWh`.
   * While a legionella cycle is due, it also wants filling to its setpoint, so that the
   * heat pump does the bulk of the heating and the immersion heater only the final boost.
   */
  heatWantedKWh(maxKWh: number, step = -1): number {
    if (this.storedKWh < this.reheatBelowKWh) this.reheating = true;
    if (step >= 0 && this.legionellaDue(step)) this.reheating = true;
    if (!this.reheating) return 0;
    return Math.min(maxKWh, this.roomKWh());
  }

  /** Heat that would fill the tank to its setpoint, kWh. */
  roomKWh(): number {
    return Math.max(0, this.capacityKWh - this.storedKWh);
  }

  /** True when the tank is at its setpoint, so a legionella cycle can boost it. */
  isFull(): boolean {
    return this.storedKWh >= this.capacityKWh - 1e-6;
  }

  /** True when a legionella cycle may be scheduled: in the last day before it is due, or running. */
  legionellaDue(step: number): boolean {
    return this.legionellaRunning || step >= this.legionellaDueStep - STEPS_PER_DAY;
  }

  /** Heat still needed to finish a legionella cycle, kWh. */
  legionellaRemainingKWh(): number {
    return Math.max(0, this.capacityKWh + this.legionellaBoostKWh - this.storedKWh);
  }

  /** True when the cycle must run this step to finish by its deadline. */
  legionellaMustRun(step: number): boolean {
    if (this.legionellaRunning) return true;
    if (!this.legionellaDue(step) || this.immersionStepKWh <= 0) return false;
    // Allow one spare step for the draws that happen while it heats.
    const stepsNeeded = Math.ceil(this.legionellaRemainingKWh() / this.immersionStepKWh) + 1;
    return this.legionellaDueStep - step <= stepsNeeded;
  }

  /**
   * Run the immersion heater for this step's part of a legionella cycle, and
   * return the heat (and electricity: an immersion heater turns all of it into
   * heat) it used, kWh. Ends the cycle once the cylinder is at temperature.
   */
  runLegionella(step: number): number {
    const heatKWh = Math.min(this.immersionStepKWh, this.legionellaRemainingKWh());
    this.storedKWh += heatKWh;
    this.legionellaRunning = true;
    if (this.legionellaRemainingKWh() <= 1e-9) {
      this.legionellaRunning = false;
      this.legionellaDueStep = step + 1 + this.legionellaIntervalSteps;
      this.reheating = false;
    }
    return heatKWh;
  }

  apply(heatKWh: number): void {
    this.storedKWh += heatKWh;
    if (this.storedKWh >= this.capacityKWh - 1e-9) this.reheating = false;
  }
}
