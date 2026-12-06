import { STEP_HOURS } from "../../shared/time.ts";

/** Add to a Celsius temperature to get kelvin. */
const CELSIUS_TO_KELVIN = 273.15;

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

  /**
   * COP for a flow temperature and outdoor temperature, °C.
   *
   * The ideal (Carnot) heating COP is T_hot / (T_hot - T_cold). It comes from
   * the second law of thermodynamics, which works with absolute temperatures,
   * so T_hot must be in kelvin: a ratio of Celsius values depends on where
   * Celsius puts its zero and gives nonsense (for example, a negative COP
   * when the flow is below 0 °C). The temperature lift, T_hot - T_cold, is
   * the same in °C and K because the two scales differ only by an offset, so
   * it needs no conversion.
   */
  cop(flowC: number, outdoorC: number): number {
    // Floor the lift at 5 K so the COP stays finite when outdoor air is nearly as warm as the flow.
    const lift = Math.max(flowC - outdoorC, 5);
    const flowK = flowC + CELSIUS_TO_KELVIN;
    const cop = (this.params.carnotFraction * flowK) / lift;
    return Math.min(this.params.maxCop, Math.max(this.params.minCop, cop));
  }

  spaceCop(outdoorC: number): number {
    return this.cop(this.params.spaceFlowTemperatureC, outdoorC);
  }

  hotWaterCop(outdoorC: number): number {
    return this.cop(this.params.hotWaterFlowTemperatureC, outdoorC);
  }
}
