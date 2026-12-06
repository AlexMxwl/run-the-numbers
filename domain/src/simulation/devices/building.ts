import { STEP_HOURS } from "../../shared/time.ts";

export interface BuildingParams {
  /** Heat lost per degree of indoor-outdoor difference, W/K. */
  readonly heatLossWPerK: number;
  /** Heat stored per degree of indoor temperature, kWh/K. */
  readonly thermalMassKWhPerK: number;
  /** Thermostat setting in the day, °C. */
  readonly daySetpointC: number;
  /** Thermostat setting at night, °C. */
  readonly nightSetpointC: number;
  /** First and last-plus-one half-hour slots of the day setpoint (14 = 07:00, 44 = 22:00). */
  readonly dayStartSlot: number;
  readonly dayEndSlot: number;
  /** Steady heat from people and sunshine through windows, kW. Electricity used indoors is added on top. */
  readonly otherGainsKW: number;
}

/**
 * The building's heat balance as a single thermal node (an RC model): indoor
 * temperature rises with heat delivered and internal gains, and falls with
 * heat lost to outdoors. This is the feedback loop between heating demand
 * and outdoor temperature.
 */
export class Building {
  /** Indoor air temperature, °C. */
  indoorTemperatureC: number;
  private readonly lossKWhPerKStep: number;
  private readonly otherGainsKWh: number;

  private readonly params: BuildingParams;

  constructor(params: BuildingParams) {
    this.params = params;
    this.lossKWhPerKStep = (params.heatLossWPerK / 1000) * STEP_HOURS;
    this.otherGainsKWh = params.otherGainsKW * STEP_HOURS;
    this.indoorTemperatureC = params.daySetpointC;
  }

  /** Thermostat setting for half-hour slot `slot` of the day, °C. */
  setpointC(slot: number): number {
    return slot >= this.params.dayStartSlot && slot < this.params.dayEndSlot
      ? this.params.daySetpointC
      : this.params.nightSetpointC;
  }

  /**
   * Heat needed this step to reach the setpoint by the end of the step, kWh,
   * given outdoor temperature and internal gains (kWh) such as electricity
   * used indoors.
   */
  heatWantedKWh(slot: number, outdoorC: number, internalGainsKWh: number): number {
    const lossKWh = this.lossKWhPerKStep * (this.indoorTemperatureC - outdoorC);
    const raiseKWh =
      this.params.thermalMassKWhPerK * (this.setpointC(slot) - this.indoorTemperatureC);
    return Math.max(0, raiseKWh + lossKWh - internalGainsKWh - this.otherGainsKWh);
  }

  /** Advance the indoor temperature by one step with `heatKWh` delivered. */
  apply(heatKWh: number, outdoorC: number, internalGainsKWh: number): void {
    const lossKWh = this.lossKWhPerKStep * (this.indoorTemperatureC - outdoorC);
    this.indoorTemperatureC +=
      (heatKWh + internalGainsKWh + this.otherGainsKWh - lossKWh) / this.params.thermalMassKWhPerK;
  }
}
