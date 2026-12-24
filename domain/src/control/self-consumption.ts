import type { ControlStrategy, Dispatch, DispatchInput } from "./strategy.ts";

/**
 * Use solar first, then the battery, then the grid. Spare solar charges the
 * battery, then tops up the hot water tank, then pre-heats the home, and
 * anything left is exported.
 * The EV charges at full power as soon as it is plugged in, until it reaches its target.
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
  }
}
