import type { Conditions } from "#src/shared/conditions.ts";

/** What a strategy knows when it decides one step. Energies are kWh for this step. */
export interface DispatchInput {
  /** Step index. */
  step: number;
  /** Half-hour slot of the day (0 = 00:00). */
  slot: number;
  /** Solar generation. */
  solarKWh: number;
  /** Demand that must be met this step: base load plus heat pump. */
  fixedLoadKWh: number;
  /** Most the home battery can take and deliver (0 if there is none). */
  batteryMaxChargeKWh: number;
  batteryMaxDischargeKWh: number;
  /** Most the EV can draw this step (0 if absent, away or full). */
  evMaxChargeKWh: number;
  /** Most the EV charger can deliver in a step, whatever the EV's state (0 if there is no EV). */
  evChargerStepKWh: number;
  /** Energy the EV still needs to reach its target. */
  evNeededKWh: number;
  /** Steps until the EV next leaves. */
  evStepsUntilDeparture: number;
}

/**
 * What a strategy decides for one step. Grid import and export are not
 * decided: they are whatever balances the step.
 */
export interface Dispatch {
  evChargeKWh: number;
  batteryChargeKWh: number;
  batteryDischargeKWh: number;
}

/** A set of rules that decides how flexible devices run in each step. */
export interface ControlStrategy {
  readonly name: string;
  /** Called once before a run with the run's conditions. */
  prepare(conditions: Conditions): void;
  /** Fill `out` for this step. `out` is reused between steps, so set every field. */
  dispatch(input: DispatchInput, out: Dispatch): void;
}
