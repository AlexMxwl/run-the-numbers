import { STEP_HOURS, STEPS_PER_DAY } from "#src/shared/time.ts";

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
  /**
   * Most the home may be heated above the thermostat setting to store heat in
   * its fabric ahead of more expensive hours, °C. 0 turns pre-heating off.
   */
  readonly maxPreHeatC: number;
}

/**
 * How far ahead pre-heating looks for a higher setpoint, in steps: 3 hours.
 * A home may warm up for the day setpoint from 3 hours before it starts (a
 * whole early-morning cheap window on a heat pump tariff), but not all night.
 */
export const PRE_HEAT_LOOKAHEAD_STEPS = 6;

/**
 * The building's heat balance as a single thermal node (an RC model): indoor
 * temperature rises with heat delivered and internal gains, and falls with
 * heat lost to outdoors. This is the feedback loop between heating demand
 * and outdoor temperature.
 *
 * The same thermal mass lets the home store heat: warmed a little above the
 * setpoint in cheap hours, it coasts through more expensive ones, asking for no heat
 * until it cools back to the setpoint. Running warmer loses more heat, and
 * the model counts that, since loss follows the indoor temperature.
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
    return this.heatToReachKWh(this.setpointC(slot), outdoorC, internalGainsKWh);
  }

  /**
   * Top of the comfort band, °C: the highest setpoint from now until
   * PRE_HEAT_LOOKAHEAD_STEPS ahead, plus the most pre-heating allowed. Looking
   * ahead lets the home warm up in cheap hours before the day setpoint starts.
   */
  preHeatCeilingC(slot: number): number {
    let setpoint = this.setpointC(slot);
    for (let ahead = 1; ahead <= PRE_HEAT_LOOKAHEAD_STEPS; ahead++) {
      setpoint = Math.max(setpoint, this.setpointC((slot + ahead) % STEPS_PER_DAY));
    }
    return setpoint + this.params.maxPreHeatC;
  }

  /**
   * Heat that could be stored this step on top of `heatWantedKWh`, kWh: what
   * it takes to reach the top of the comfort band by the end of the step,
   * less what reaching the setpoint already takes. Zero unless the home is
   * losing heat overall at the setpoint it is heading for, so it never
   * pre-heats when it would not need heating anyway.
   */
  preHeatRoomKWh(slot: number, outdoorC: number, internalGainsKWh: number): number {
    if (this.params.maxPreHeatC <= 0) return 0;
    const ceilingC = this.preHeatCeilingC(slot);
    const setpointC = ceilingC - this.params.maxPreHeatC;
    const netLossKWh =
      this.lossKWhPerKStep * (setpointC - outdoorC) - internalGainsKWh - this.otherGainsKWh;
    if (netLossKWh <= 0) return 0;
    return Math.max(
      0,
      this.heatToReachKWh(ceilingC, outdoorC, internalGainsKWh) -
        this.heatWantedKWh(slot, outdoorC, internalGainsKWh),
    );
  }

  /** Heat needed this step to reach `targetC` by the end of the step, kWh. */
  private heatToReachKWh(targetC: number, outdoorC: number, internalGainsKWh: number): number {
    const lossKWh = this.lossKWhPerKStep * (this.indoorTemperatureC - outdoorC);
    const raiseKWh = this.params.thermalMassKWhPerK * (targetC - this.indoorTemperatureC);
    return Math.max(0, raiseKWh + lossKWh - internalGainsKWh - this.otherGainsKWh);
  }

  /** Advance the indoor temperature by one step with `heatKWh` delivered. */
  apply(heatKWh: number, outdoorC: number, internalGainsKWh: number): void {
    const lossKWh = this.lossKWhPerKStep * (this.indoorTemperatureC - outdoorC);
    this.indoorTemperatureC +=
      (heatKWh + internalGainsKWh + this.otherGainsKWh - lossKWh) / this.params.thermalMassKWhPerK;
  }
}
