import { STEP_HOURS, STEPS_PER_DAY, isWeekend } from "#src/shared/time.ts";

export interface ElectricVehicleParams {
  /** Usable battery capacity, kWh. */
  readonly batteryKWh: number;
  /** Home charger power, kW. */
  readonly chargerKW: number;
  /** Share of energy drawn from the wall that reaches the battery, 0 to 1. */
  readonly chargingEfficiency: number;
  /** Energy used per kilometre driven, kWh/km. */
  readonly kWhPerKm: number;
  /** Kilometres driven on each weekday trip. */
  readonly weekdayKm: number;
  /** Half-hour slots when the car leaves and returns on weekdays (16 = 08:00, 36 = 18:00). */
  readonly departureSlot: number;
  readonly returnSlot: number;
  /** Charge level to reach by the next departure, as a share of capacity, 0 to 1. */
  readonly targetFraction: number;
}

/**
 * An electric vehicle with a simple weekday commute: away from the
 * departure slot to the return slot on weekdays, at home and plugged in the
 * rest of the time. The trip's energy comes off the battery when it returns.
 */
export class ElectricVehicle {
  /** Energy in the car's battery, kWh. */
  stateOfChargeKWh: number;
  /** True while the car is at home and plugged in. */
  pluggedIn = true;
  /** Steps until the car next leaves, or a large number if it does not leave again this year. */
  stepsUntilDeparture = 0;
  readonly targetKWh: number;
  readonly maxStepKWh: number;
  private readonly params: ElectricVehicleParams;
  private readonly tripKWh: number;
  /** Step index of every departure and return in the year, in order. */
  private readonly departures: Int32Array;
  private readonly returns: Int32Array;
  private nextDeparture = 0;
  private nextReturn = 0;

  constructor(params: ElectricVehicleParams, year: number, steps: number) {
    this.params = params;
    this.targetKWh = params.batteryKWh * params.targetFraction;
    this.maxStepKWh = params.chargerKW * STEP_HOURS;
    this.tripKWh = params.weekdayKm * params.kWhPerKm;
    this.stateOfChargeKWh = this.targetKWh;

    const days = steps / STEPS_PER_DAY;
    const departures: number[] = [];
    const returns: number[] = [];
    for (let day = 0; day < days; day++) {
      if (isWeekend(year, day)) continue;
      departures.push(day * STEPS_PER_DAY + params.departureSlot);
      returns.push(day * STEPS_PER_DAY + params.returnSlot);
    }
    this.departures = Int32Array.from(departures);
    this.returns = Int32Array.from(returns);
  }

  /** Update whether the car is home at the start of `step`. Call once per step, in order. */
  advance(step: number): void {
    if (
      this.nextDeparture < this.departures.length &&
      this.departures[this.nextDeparture] === step
    ) {
      this.pluggedIn = false;
      this.nextDeparture++;
    }
    if (this.nextReturn < this.returns.length && this.returns[this.nextReturn] === step) {
      this.pluggedIn = true;
      this.stateOfChargeKWh = Math.max(0, this.stateOfChargeKWh - this.tripKWh);
      this.nextReturn++;
    }
    this.stepsUntilDeparture =
      this.nextDeparture < this.departures.length
        ? this.departures[this.nextDeparture]! - step
        : 1 << 30;
  }

  /** Energy to draw from the wall to reach the target, kWh. */
  neededKWh(): number {
    return Math.max(0, (this.targetKWh - this.stateOfChargeKWh) / this.params.chargingEfficiency);
  }

  /** Most energy it can draw from the wall this step, kWh. */
  maxChargeKWh(): number {
    return this.pluggedIn ? Math.min(this.maxStepKWh, this.neededKWh()) : 0;
  }

  /** Charge with energy drawn from the wall, kWh, and return the energy lost in charging, kWh. */
  apply(chargeKWh: number): number {
    const storedKWh = chargeKWh * this.params.chargingEfficiency;
    this.stateOfChargeKWh += storedKWh;
    return chargeKWh - storedKWh;
  }
}
