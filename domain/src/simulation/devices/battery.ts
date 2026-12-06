import { STEP_HOURS } from "../../shared/time.ts";

export interface BatteryParams {
  /** Usable capacity, kWh. */
  readonly capacityKWh: number;
  /** Maximum charge and discharge power at the AC side, kW. */
  readonly powerKW: number;
  /** Round-trip efficiency, 0 to 1. Losses are split evenly between charging and discharging. */
  readonly roundTripEfficiency: number;
  /** Charge kept back and never discharged, as a share of capacity, 0 to 1. */
  readonly reserveFraction: number;
}

/** A home battery. All energies passed in and out are AC-side kWh per step. */
export class Battery {
  /** Stored energy, kWh. */
  stateOfChargeKWh: number;
  readonly minKWh: number;
  readonly maxKWh: number;
  private readonly oneWayEfficiency: number;
  private readonly maxStepKWh: number;

  constructor(params: BatteryParams) {
    this.minKWh = params.capacityKWh * params.reserveFraction;
    this.maxKWh = params.capacityKWh;
    this.oneWayEfficiency = Math.sqrt(params.roundTripEfficiency);
    this.maxStepKWh = params.powerKW * STEP_HOURS;
    this.stateOfChargeKWh = this.minKWh;
  }

  /** Most AC energy the battery can take this step, kWh. */
  maxChargeKWh(): number {
    return Math.max(
      0,
      Math.min(this.maxStepKWh, (this.maxKWh - this.stateOfChargeKWh) / this.oneWayEfficiency),
    );
  }

  /** Most AC energy the battery can deliver this step, kWh. */
  maxDischargeKWh(): number {
    return Math.max(
      0,
      Math.min(this.maxStepKWh, (this.stateOfChargeKWh - this.minKWh) * this.oneWayEfficiency),
    );
  }

  /** Apply this step's flows. Callers keep within maxChargeKWh and maxDischargeKWh. */
  apply(chargeKWh: number, dischargeKWh: number): void {
    this.stateOfChargeKWh +=
      chargeKWh * this.oneWayEfficiency - dischargeKWh / this.oneWayEfficiency;
  }
}
