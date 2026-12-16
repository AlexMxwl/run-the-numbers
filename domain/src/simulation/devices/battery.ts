import { STEP_HOURS } from "#src/shared/time.ts";

/**
 * How a battery connects to the home.
 *
 * - "ac": the battery has its own inverter and connects to the home's AC
 *   wiring. Solar energy is turned into AC by the solar inverter, then back
 *   into DC by the battery's inverter to be stored, losing a little each time.
 * - "dc": the battery shares a hybrid inverter with the solar panels and sits
 *   on their DC side. Solar energy goes straight into it without conversion,
 *   and energy the inverter would otherwise clip can be stored instead.
 */
export type BatteryCoupling = "ac" | "dc";

export interface BatteryParams {
  readonly coupling: BatteryCoupling;
  /** Usable capacity, kWh. */
  readonly capacityKWh: number;
  /** Maximum charge and discharge power at the battery's own terminals, kW. */
  readonly powerKW: number;
  /**
   * Round-trip efficiency at the battery's own terminals, 0 to 1. Losses are
   * split evenly between charging and discharging. For an AC-coupled battery
   * the terminals are AC, so this includes its built-in inverter. For a
   * DC-coupled battery they are DC, so this covers the cells only, and the
   * shared inverter's losses are counted separately.
   */
  readonly roundTripEfficiency: number;
  /** Charge kept back and never discharged, as a share of capacity, 0 to 1. */
  readonly reserveFraction: number;
}

/**
 * A home battery. All energies passed in and out are kWh per step, measured
 * at the battery's own terminals (AC or DC, depending on its coupling).
 */
export class Battery {
  /** Stored energy, kWh. */
  stateOfChargeKWh: number;
  readonly coupling: BatteryCoupling;
  readonly minKWh: number;
  readonly maxKWh: number;
  /** Share of energy kept on each of the two trips, in and out: the square root of round-trip efficiency. */
  readonly oneWayEfficiency: number;
  private readonly maxStepKWh: number;

  constructor(params: BatteryParams) {
    this.coupling = params.coupling;
    this.minKWh = params.capacityKWh * params.reserveFraction;
    this.maxKWh = params.capacityKWh;
    this.oneWayEfficiency = Math.sqrt(params.roundTripEfficiency);
    // Energy = power × time: kW × hours per step = kWh per step.
    this.maxStepKWh = params.powerKW * STEP_HOURS;
    this.stateOfChargeKWh = this.minKWh;
  }

  /** Most energy the battery can take at its terminals this step, kWh. */
  maxChargeKWh(): number {
    return Math.max(
      0,
      Math.min(this.maxStepKWh, (this.maxKWh - this.stateOfChargeKWh) / this.oneWayEfficiency),
    );
  }

  /** Most energy the battery can deliver at its terminals this step, kWh. */
  maxDischargeKWh(): number {
    return Math.max(
      0,
      Math.min(this.maxStepKWh, (this.stateOfChargeKWh - this.minKWh) * this.oneWayEfficiency),
    );
  }

  /**
   * All the energy the battery could deliver at its terminals before it reaches its reserve,
   * however many steps that takes, kWh.
   */
  availableKWh(): number {
    return Math.max(0, (this.stateOfChargeKWh - this.minKWh) * this.oneWayEfficiency);
  }

  /**
   * Apply this step's flows at the terminals, and return the energy lost
   * inside the battery doing so, kWh: whatever went in or was taken out that
   * neither reached the cells nor left at the terminals. Callers keep within
   * maxChargeKWh and maxDischargeKWh.
   */
  apply(chargeKWh: number, dischargeKWh: number): number {
    const storedKWh = chargeKWh * this.oneWayEfficiency;
    const drawnKWh = dischargeKWh / this.oneWayEfficiency;
    this.stateOfChargeKWh += storedKWh - drawnKWh;
    return chargeKWh - storedKWh + (drawnKWh - dischargeKWh);
  }
}
