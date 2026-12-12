import type { ControlStrategy, Dispatch, DispatchInput } from "./strategy.ts";

/**
 * Use solar first, then the battery, then the grid. Spare solar charges the
 * battery, then tops up the hot water tank, then pre-heats the home, and
 * anything left is exported.
 * A due legionella cycle starts when spare solar covers its first step. The EV
 * charges at full power as soon as it is plugged in, until it reaches its target.
 */
export class SelfConsumptionStrategy implements ControlStrategy {
  readonly name = "Self-consumption";

  prepare(): void {}

  dispatch(input: DispatchInput, out: Dispatch): void {
    const ev = input.evMaxChargeKWh;
    const net = input.solarKWh - input.fixedLoadKWh - ev;
    out.evChargeKWh = ev;
    out.batteryChargeFromSolarKWh = net > 0 ? Math.min(net, input.batteryMaxChargeFromSolarKWh) : 0;
    out.batteryChargeFromGridKWh = 0;
    out.batteryDischargeKWh = net < 0 ? Math.min(-net, input.batteryMaxDischargeKWh) : 0;
    const spare = Math.max(0, net - out.batteryChargeFromSolarKWh);
    out.hotWaterChargeKWh = Math.min(spare, input.hotWaterMaxChargeKWh);
    out.preHeatKWh = Math.min(spare - out.hotWaterChargeKWh, input.preHeatMaxKWh);
    out.runLegionella = runOnSpareSolar(input, spare - out.hotWaterChargeKWh - out.preHeatKWh);
  }
}

/**
 * Start a due legionella cycle when spare solar covers this step's part of it. Once started,
 * the engine treats the rest of the cycle as fixed load.
 */
export function runOnSpareSolar(input: DispatchInput, spareKWh: number): boolean {
  return input.legionellaDue && input.legionellaStepKWh > 0 && spareKWh >= input.legionellaStepKWh;
}
