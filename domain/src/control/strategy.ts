import type { Conditions } from "#src/shared/conditions.ts";

/**
 * What a strategy knows when it decides one step. Energies are kWh for this
 * step, measured on the home's AC wiring unless a field says otherwise, so a
 * strategy can compare them directly with demand.
 */
export interface DispatchInput {
  /** Step index. */
  step: number;
  /** Half-hour slot of the day (0 = 00:00). */
  slot: number;
  /**
   * Solar generation, as AC. With a DC-coupled battery this can be more than
   * the inverter can put out: the extra can only go into the battery.
   */
  solarKWh: number;
  /** Demand that must be met this step: appliance load plus heat pump. */
  fixedLoadKWh: number;
  /** Most solar (on the same scale as solarKWh) the battery can take (0 if there is none). */
  batteryMaxChargeFromSolarKWh: number;
  /** Most the battery can take from the grid. */
  batteryMaxChargeFromGridKWh: number;
  /** Most the battery can deliver. */
  batteryMaxDischargeKWh: number;
  /**
   * All the energy the battery holds above its reserve, as it would arrive on the AC wiring
   * after its losses: what it could deliver over the coming steps, not just this one.
   */
  batteryAvailableKWh: number;
  /**
   * Share of the energy taken from the AC wiring to charge the battery that comes back to it
   * when discharged, 0 to 1 (1 if there is no battery). For a DC-coupled battery this
   * includes the shared inverter's two conversions.
   */
  batteryRoundTripEfficiency: number;
  /** Most the EV can draw this step (0 if absent, away or full). */
  evMaxChargeKWh: number;
  /** Most the EV charger can deliver in a step, whatever the EV's state (0 if there is no EV). */
  evChargerStepKWh: number;
  /** Energy the EV still needs to reach its target. */
  evNeededKWh: number;
  /** Steps until the EV next leaves. */
  evStepsUntilDeparture: number;
  /**
   * Most electricity the heat pump can use this step to top up the hot water tank early,
   * before it falls low enough to need reheating (0 without a heat pump, or if the tank is
   * full or the heat pump is busy). Required reheating is already in fixedLoadKWh.
   */
  hotWaterMaxChargeKWh: number;
  /**
   * Most electricity the heat pump can use this step to pre-heat the home: to warm it above
   * what the thermostat needs, up to the top of its comfort band, so it can coast through
   * more expensive hours. 0 without a heat pump, outside the heating season, when the home is
   * already at the top of the band, or when the heat pump has no capacity left. It shares
   * that spare capacity with an early hot water top-up, which the engine serves first.
   */
  preHeatMaxKWh: number;
  /** True when a legionella cycle may be run: in the last day before it is due. */
  legionellaDue: boolean;
  /** Electricity the immersion heater would use this step if the legionella cycle ran. */
  legionellaStepKWh: number;
  /** Steps until the legionella cycle must have finished (a large number if none is due). */
  legionellaStepsUntilDue: number;
  /**
   * Most the home can import from, and export to, the grid this step. The engine keeps
   * within them whatever the strategy decides, by cutting flexible flows and curtailing solar.
   */
  gridImportLimitKWh: number;
  gridExportLimitKWh: number;
}

/**
 * What a strategy decides for one step, on the same scale as DispatchInput.
 * Grid import and export are not decided: they are whatever balances the
 * step. The engine keeps every value within the device limits, charging from
 * solar first if the two charges together are more than the battery can take.
 */
export interface Dispatch {
  evChargeKWh: number;
  batteryChargeFromSolarKWh: number;
  batteryChargeFromGridKWh: number;
  batteryDischargeKWh: number;
  /** Electricity the heat pump uses to top up the hot water tank early. */
  hotWaterChargeKWh: number;
  /** Electricity the heat pump uses to pre-heat the home above its setpoint. */
  preHeatKWh: number;
  /**
   * Run the legionella cycle this step. Only acted on while one is due; once started, it runs
   * to the end. If a strategy leaves it too late, the engine starts it in time to finish.
   */
  runLegionella: boolean;
}

/** A set of rules that decides how flexible devices run in each step. */
export interface ControlStrategy {
  readonly name: string;
  /** Called once before a run with the run's conditions. */
  prepare(conditions: Conditions): void;
  /** Fill `out` for this step. `out` is reused between steps, so set every field. */
  dispatch(input: DispatchInput, out: Dispatch): void;
}
