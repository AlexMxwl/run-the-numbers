import type { Conditions } from "#src/shared/conditions.ts";
import { STEPS_PER_DAY } from "#src/shared/time.ts";
import { runOnSpareSolar } from "./self-consumption.ts";
import type { ControlStrategy, Dispatch, DispatchInput } from "./strategy.ts";

/** Share of each day's half-hours treated as cheap. */
const CHEAP_QUANTILE = 0.25;

/**
 * How fast the estimate of the home's demand in each half-hour of the day follows what it
 * has just seen: each day moves it this share of the way to that day's value. It rises
 * faster than it falls, so it leans towards the busier days: running short means buying
 * back at an expensive rate, which costs more than holding a little too much.
 */
const DEMAND_RISE = 0.5;
const DEMAND_FALL = 0.1;

/**
 * Shift grid use into the cheapest half-hours, and keep the battery for the
 * most expensive ones.
 *
 * At the start of each day it ranks that day's import prices. The cheapest
 * quarter counts as cheap. A tariff whose cheap rate lasts less than a
 * quarter of the day (Octopus Flux's three hours, say) has no cheap quarter
 * that stands apart from its day rate, so there its cheapest rate alone
 * counts as cheap. A flat price has no cheap half-hours.
 *
 * In cheap half-hours the battery fills from the grid, the EV charges at full
 * power, the hot water tank is topped up, the home is pre-heated up to the
 * top of its comfort band, and a due legionella cycle runs. The home then
 * coasts through the more expensive hours that follow, needing no heat until it cools
 * back to its setpoint.
 *
 * Otherwise it behaves like self-consumption, with three differences:
 * - The EV only takes spare solar unless it must charge now to reach its
 *   target by departure.
 * - The battery holds back enough charge for the home's demand in more expensive
 *   half-hours still to come before it can next refill, and only covers the
 *   home now from what is left over.
 * - When the export price now is the best of the day ahead and beats the
 *   cheapest import price before the battery can next refill, even after the
 *   battery's round-trip losses, the battery
 *   sells what it holds beyond the home's demand in the half-hours where
 *   importing would cost more than this export earns. On Octopus Flux, for
 *   example, it keeps enough for the 16:00 to 19:00 peak and exports the
 *   rest at the peak export rate.
 *
 * It does not know the home's future demand, so it estimates it for each
 * half-hour of the day from the demand it has seen at that time on earlier
 * days, net of solar.
 */
export class TimeOfUseStrategy implements ControlStrategy {
  readonly name = "Time of use";
  private prices: Float32Array = new Float32Array(0);
  private exportPrices: Float32Array = new Float32Array(0);
  /** 1 for each step that counts as cheap. */
  private cheap: Uint8Array = new Uint8Array(0);
  private readonly window = new Float32Array(STEPS_PER_DAY);
  /** Estimated demand the battery would cover in each half-hour of the day, kWh. */
  private readonly demand = new Float64Array(STEPS_PER_DAY);
  private readonly demandSeen = new Uint8Array(STEPS_PER_DAY);
  // Set by lookAhead for the current step.
  private holdKWh = 0;
  private keepForExportKWh = 0;
  private exportPays = false;

  prepare(conditions: Conditions): void {
    this.prices = conditions.importPencePerKWh;
    this.exportPrices = conditions.exportPencePerKWh;
    this.cheap = new Uint8Array(conditions.steps);
    for (let dayStart = 0; dayStart < conditions.steps; dayStart += STEPS_PER_DAY) {
      this.markCheap(dayStart);
    }
    this.demand.fill(0);
    this.demandSeen.fill(0);
  }

  dispatch(input: DispatchInput, out: Dispatch): void {
    const step = input.step;
    const cheap = this.cheap[step] === 1;

    const surplus = Math.max(0, input.solarKWh - input.fixedLoadKWh);
    const mustCharge =
      input.evNeededKWh > (input.evStepsUntilDeparture - 1) * input.evChargerStepKWh;
    const ev = cheap || mustCharge ? input.evMaxChargeKWh : Math.min(input.evMaxChargeKWh, surplus);
    out.evChargeKWh = ev;

    const net = input.solarKWh - input.fixedLoadKWh - ev;
    // Solar left over after the home and the EV goes into the battery first, in every
    // half-hour, whether or not the grid import price is low.
    const solarToBattery = net > 0 ? Math.min(net, input.batteryMaxChargeFromSolarKWh) : 0;
    out.batteryChargeFromSolarKWh = solarToBattery;
    if (cheap) {
      // Fill the rest of the battery from the grid. The engine trims this if the
      // solar charge already uses some of the battery's room.
      out.batteryChargeFromGridKWh = input.batteryMaxChargeFromGridKWh;
      out.batteryDischargeKWh = 0;
    } else {
      out.batteryChargeFromGridKWh = 0;
      out.batteryDischargeKWh = 0;
      if (input.batteryMaxDischargeKWh > 0) {
        this.lookAhead(
          step,
          Math.max(0, input.fixedLoadKWh - input.solarKWh),
          input.batteryRoundTripEfficiency,
        );
        const available = input.batteryAvailableKWh;
        const forHome = net < 0 ? Math.min(-net, Math.max(0, available - this.holdKWh)) : 0;
        const forExport = this.exportPays ? Math.max(0, available - this.keepForExportKWh) : 0;
        const discharge = Math.min(input.batteryMaxDischargeKWh, Math.max(forHome, forExport));
        out.batteryDischargeKWh = discharge;
        // A battery cannot charge and discharge at once: while it sells, solar is sold too.
        if (discharge > 0) out.batteryChargeFromSolarKWh = 0;
      }
    }
    const spare = Math.max(0, net - solarToBattery);
    out.hotWaterChargeKWh = cheap
      ? input.hotWaterMaxChargeKWh
      : Math.min(spare, input.hotWaterMaxChargeKWh);
    const spareAfterHotWater = spare - out.hotWaterChargeKWh;
    out.preHeatKWh = cheap
      ? input.preHeatMaxKWh
      : Math.min(Math.max(0, spareAfterHotWater), input.preHeatMaxKWh);
    out.runLegionella =
      (cheap && input.legionellaDue) || runOnSpareSolar(input, spareAfterHotWater - out.preHeatKWh);

    this.learnDemand(input.slot, Math.max(0, input.fixedLoadKWh - input.solarKWh));
  }

  /** Mark the cheap steps of the 24 hours starting at `dayStart`, from their prices alone. */
  private markCheap(dayStart: number): void {
    const steps = this.prices.length;
    for (let i = 0; i < STEPS_PER_DAY; i++) this.window[i] = this.prices[(dayStart + i) % steps]!;
    this.window.sort();
    const cheapest = this.window[0]!;
    const low = this.window[Math.floor(CHEAP_QUANTILE * STEPS_PER_DAY) - 1]!;
    const high = this.window[Math.floor((1 - CHEAP_QUANTILE) * STEPS_PER_DAY)]!;
    // The cheapest quarter, if it stands apart from the most expensive. If it does not, a cheap
    // rate shorter than a quarter of the day can still stand below the rest, so take the
    // cheapest rate alone. With no spread at all (a flat price), nothing counts as cheap.
    const threshold = low < high ? low : cheapest < high ? cheapest : -Infinity;
    const end = Math.min(dayStart + STEPS_PER_DAY, steps);
    for (let step = dayStart; step < end; step++) {
      this.cheap[step] = this.prices[step]! <= threshold ? 1 : 0;
    }
  }

  /**
   * Look at the half-hours from the next one until the battery can next refill from the
   * grid, at most a day ahead, and set how much charge to hold back for the home's demand
   * in them, and whether selling now pays. `demandNowKWh` stands in for the demand of any
   * half-hour of the day not yet seen. Selling only pays if what it earns is more than it
   * costs to buy the energy back when the battery refills, after the losses of the round trip.
   */
  private lookAhead(step: number, demandNowKWh: number, roundTripEfficiency: number): void {
    const prices = this.prices;
    const exportPrices = this.exportPrices;
    const cheap = this.cheap;
    const demandEstimate = this.demand;
    const demandSeen = this.demandSeen;
    const importNow = prices[step]!;
    const exportNow = exportPrices[step]!;
    let hold = 0;
    let keepForExport = 0;
    let bestExportAhead = -Infinity;
    let cheapestImportAhead = Infinity;
    const end = Math.min(step + STEPS_PER_DAY, prices.length);
    let slot = (step + 1) % STEPS_PER_DAY;
    for (let ahead = step + 1; ahead < end; ahead++) {
      const importAhead = prices[ahead]!;
      if (importAhead < cheapestImportAhead) cheapestImportAhead = importAhead;
      // From here the battery refills from the grid, so charge held for later is not needed.
      if (cheap[ahead] === 1) break;
      const exportAhead = exportPrices[ahead]!;
      if (exportAhead > bestExportAhead) bestExportAhead = exportAhead;
      const demand = demandSeen[slot] === 1 ? demandEstimate[slot]! : demandNowKWh;
      if (importAhead > importNow) hold += demand;
      if (importAhead > exportNow) keepForExport += demand;
      if (++slot === STEPS_PER_DAY) slot = 0;
    }
    this.holdKWh = hold;
    this.keepForExportKWh = keepForExport;
    this.exportPays =
      exportNow >= bestExportAhead && exportNow * roundTripEfficiency > cheapestImportAhead;
  }

  /** Update the estimate of the demand the battery would cover in this half-hour of the day. */
  private learnDemand(slot: number, demandKWh: number): void {
    if (this.demandSeen[slot] === 1) {
      const change = demandKWh - this.demand[slot]!;
      this.demand[slot] = this.demand[slot]! + (change > 0 ? DEMAND_RISE : DEMAND_FALL) * change;
    } else {
      this.demand[slot] = demandKWh;
      this.demandSeen[slot] = 1;
    }
  }
}
