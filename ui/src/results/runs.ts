import type { PoolResult } from "@rtn/worker";
import type { Inputs } from "#src/inputs/inputs.ts";
import { STRATEGY_NAMES, TARIFF_NAMES } from "#src/inputs/names.ts";

/** One finished run, as listed in the results table. */
export interface Run {
  readonly id: string;
  /** Run number on this page, from 1. */
  readonly number: number;
  readonly household: string;
  readonly tariff: string;
  readonly strategy: string;
  readonly outcome: PoolResult;
}

/** "Solar, battery (DC)" or "No devices" for the appliance load alone. */
export function describeHousehold(inputs: Inputs): string {
  const { devices } = inputs;
  const parts: string[] = [];
  if (devices.solar) parts.push("solar");
  if (devices.battery) parts.push(`battery (${inputs.batteryCoupling.toUpperCase()})`);
  if (devices.heatPump) parts.push("heat pump");
  if (devices.ev) parts.push("EV");
  if (parts.length === 0) return "No devices";
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function describeRun(inputs: Inputs, number: number, outcome: PoolResult): Run {
  return {
    id: outcome.result.id,
    number,
    household: describeHousehold(inputs),
    tariff: TARIFF_NAMES[inputs.tariff],
    strategy: STRATEGY_NAMES[inputs.strategy],
    outcome,
  };
}
