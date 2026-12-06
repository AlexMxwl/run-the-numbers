import { STEP_HOURS } from "../../shared/time.ts";

export interface HeatPumpParams {
  /** Most heat it can deliver, kW thermal. */
  readonly maxThermalKW: number;
  /** Water flow temperature for space heating, °C. */
  readonly spaceFlowTemperatureC: number;
  /** Water flow temperature for hot water, °C. Higher, so less efficient. */
  readonly hotWaterFlowTemperatureC: number;
  /** Share of the ideal (Carnot) efficiency achieved, 0 to 1. */
  readonly carnotFraction: number;
  /** Lowest and highest coefficient of performance allowed. */
  readonly minCop: number;
  readonly maxCop: number;
}

/**
 * An air-source heat pump. Its coefficient of performance (COP, heat out per
 * unit of electricity in) falls as the outdoor air gets colder and as the
 * flow temperature rises.
 */
export class HeatPump {
  readonly maxStepKWh: number;

  private readonly params: HeatPumpParams;

  constructor(params: HeatPumpParams) {
    this.params = params;
    this.maxStepKWh = params.maxThermalKW * STEP_HOURS;
  }

  /** COP for a flow temperature and outdoor temperature, °C. */
  cop(flowC: number, outdoorC: number): number {
    const lift = Math.max(flowC - outdoorC, 5);
    const cop = (this.params.carnotFraction * (flowC + 273.15)) / lift;
    return Math.min(this.params.maxCop, Math.max(this.params.minCop, cop));
  }

  spaceCop(outdoorC: number): number {
    return this.cop(this.params.spaceFlowTemperatureC, outdoorC);
  }

  hotWaterCop(outdoorC: number): number {
    return this.cop(this.params.hotWaterFlowTemperatureC, outdoorC);
  }
}
