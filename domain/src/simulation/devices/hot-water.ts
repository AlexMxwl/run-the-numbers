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
  /** Days from one legionella cycle to the next. 0 turns the cycle off. */
  readonly legionellaIntervalDays: number;
  /** Half-hour slot of the day in which every legionella cycle starts (0 = 00:00). */
  readonly legionellaStartSlot: number;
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
 * - Legionella cycle: every so many days, always at the same time of day, the
 *   heat pump fills the cylinder to its setpoint and the immersion heater then
 *   raises all of it to the legionella temperature. As on a real controller, the
 *   time is fixed when the system is set up, so no strategy can move it.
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
  /** Step at which the next legionella cycle starts. Infinity when the cycle is off. */
  nextLegionellaStep: number;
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
    const runsCycles = params.legionellaIntervalDays > 0 && params.immersionKW > 0;
    // Whole days, so that every cycle starts at the same time of day.
    const intervalDays = Math.max(1, Math.round(params.legionellaIntervalDays));
    this.legionellaIntervalSteps = runsCycles ? intervalDays * STEPS_PER_DAY : Infinity;
    this.nextLegionellaStep = runsCycles
      ? (intervalDays - 1) * STEPS_PER_DAY + params.legionellaStartSlot
      : Infinity;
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
   * A legionella cycle that has reached its start time also wants filling to its setpoint, so
   * that the heat pump does the bulk of the heating and the immersion heater only the final boost.
   */
  heatWantedKWh(maxKWh: number, step = -1): number {
    if (this.storedKWh < this.reheatBelowKWh) this.reheating = true;
    while (step >= this.nextLegionellaStep) {
      this.legionellaRunning = true;
      this.nextLegionellaStep += this.legionellaIntervalSteps;
    }
    if (this.legionellaRunning) this.reheating = true;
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

  /** Heat still needed to finish a legionella cycle, kWh. */
  legionellaRemainingKWh(): number {
    return Math.max(0, this.capacityKWh + this.legionellaBoostKWh - this.storedKWh);
  }

  /**
   * Heat the immersion heater adds this step, kWh: none until a cycle has started and the heat
   * pump has filled the tank. An immersion heater turns all its electricity into heat, so this
   * is its electricity too.
   */
  legionellaWantedKWh(): number {
    if (!this.legionellaRunning || !this.isFull()) return 0;
    return Math.min(this.immersionStepKWh, this.legionellaRemainingKWh());
  }

  /** Add this step's heat from the immersion heater, and end the cycle once it is at temperature. */
  applyLegionella(heatKWh: number): void {
    this.storedKWh += heatKWh;
    if (this.legionellaRunning && this.legionellaRemainingKWh() <= 1e-9) {
      this.legionellaRunning = false;
      this.reheating = false;
    }
  }

  apply(heatKWh: number): void {
    this.storedKWh += heatKWh;
    if (this.storedKWh >= this.capacityKWh - 1e-9) this.reheating = false;
  }
}
