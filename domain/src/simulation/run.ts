import { account, type Accounts } from "#src/accounting/accounts.ts";
import type { ControlStrategy } from "#src/control/strategy.ts";
import type { Conditions } from "#src/shared/conditions.ts";
import { simulate, type SimulationRecord } from "./engine.ts";
import type { HouseholdConfig } from "./household.ts";

export interface RunResult {
  readonly record: SimulationRecord;
  readonly accounts: Accounts;
}

/** Simulate a household and account for the results. */
export function runScenario(
  household: HouseholdConfig,
  conditions: Conditions,
  strategy: ControlStrategy,
  record?: SimulationRecord,
): RunResult {
  const filled = simulate(household, conditions, strategy, record);
  return { record: filled, accounts: account(filled, conditions) };
}
