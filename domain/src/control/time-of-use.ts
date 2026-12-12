import type { Conditions } from "#src/shared/conditions.ts";
import { STEPS_PER_DAY } from "#src/shared/time.ts";
import { runOnSpareSolar } from "./self-consumption.ts";
import type { ControlStrategy, Dispatch, DispatchInput } from "./strategy.ts";

/** Share of each day's half-hours treated as cheap. */
const CHEAP_QUANTILE = 0.25;

/**
 * Shift grid use into the cheapest half-hours. At the start of each day it
 * ranks the next 24 hours of import prices; the cheapest quarter counts as
 * cheap. In cheap half-hours the battery fills from the grid, the EV charges
 * at full power, the hot water tank is topped up, the home is pre-heated up
 * to the top of its comfort band, and a due legionella cycle runs. The home
 * then coasts through the dearer hours that follow, needing no heat until it
 * cools back to its setpoint. Otherwise it behaves like self-consumption,
 * except that the EV only takes spare solar unless it must charge now to
 * reach its target by departure. A flat price has no cheap half-hours.
 */
export class TimeOfUseStrategy implements ControlStrategy {
  readonly name = "Time of use";
  private prices: Float32Array = new Float32Array(0);
  private readonly window = new Float32Array(STEPS_PER_DAY);
  private cheapThreshold = -Infinity;

  prepare(conditions: Conditions): void {
    this.prices = conditions.importPencePerKWh;
    this.cheapThreshold = -Infinity;
  }

  dispatch(input: DispatchInput, out: Dispatch): void {
    if (input.slot === 0 || input.step === 0) this.rankNextDay(input.step);
    const price = this.prices[input.step]!;
    const cheap = price <= this.cheapThreshold;

    const surplus = Math.max(0, input.solarKWh - input.fixedLoadKWh);
    const mustCharge =
      input.evNeededKWh > (input.evStepsUntilDeparture - 1) * input.evChargerStepKWh;
    const ev = cheap || mustCharge ? input.evMaxChargeKWh : Math.min(input.evMaxChargeKWh, surplus);
    out.evChargeKWh = ev;

    const net = input.solarKWh - input.fixedLoadKWh - ev;
    // Solar left over after the home and the EV goes into the battery first, in every
    // half-hour, whether or not the grid import price is low.
    out.batteryChargeFromSolarKWh = net > 0 ? Math.min(net, input.batteryMaxChargeFromSolarKWh) : 0;
    if (cheap) {
      // Fill the rest of the battery from the grid. The engine trims this if the
      // solar charge already uses some of the battery's room.
      out.batteryChargeFromGridKWh = input.batteryMaxChargeFromGridKWh;
      out.batteryDischargeKWh = 0;
    } else {
      out.batteryChargeFromGridKWh = 0;
      out.batteryDischargeKWh = net < 0 ? Math.min(-net, input.batteryMaxDischargeKWh) : 0;
    }
    const spare = Math.max(0, net - out.batteryChargeFromSolarKWh);
    out.hotWaterChargeKWh = cheap
      ? input.hotWaterMaxChargeKWh
      : Math.min(spare, input.hotWaterMaxChargeKWh);
    const spareAfterHotWater = spare - out.hotWaterChargeKWh;
    out.preHeatKWh = cheap
      ? input.preHeatMaxKWh
      : Math.min(Math.max(0, spareAfterHotWater), input.preHeatMaxKWh);
    out.runLegionella =
      (cheap && input.legionellaDue) || runOnSpareSolar(input, spareAfterHotWater - out.preHeatKWh);
  }

  /** Set the cheap threshold from the prices of the 24 hours starting at `step`. */
  private rankNextDay(step: number): void {
    const steps = this.prices.length;
    for (let i = 0; i < STEPS_PER_DAY; i++) this.window[i] = this.prices[(step + i) % steps]!;
    this.window.sort();
    const low = this.window[Math.floor(CHEAP_QUANTILE * STEPS_PER_DAY) - 1]!;
    const high = this.window[Math.floor((1 - CHEAP_QUANTILE) * STEPS_PER_DAY)]!;
    // With no spread between cheap and dear (a flat price), nothing counts as cheap.
    this.cheapThreshold = low < high ? low : -Infinity;
  }
}
