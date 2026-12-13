/**
 * Shape a baseline comparison into chart rows: one row for the fossil-fuel
 * setup and one for the household's system, split by fuel. Money in pounds,
 * carbon in kgCO2e.
 */
import type { BaselineComparison, WholeHomeTotals } from "@rtn/domain";
import { penceToPounds } from "#src/format.ts";

export interface FuelRow {
  readonly setup: string;
  readonly electricity: number;
  readonly gas: number;
  readonly petrol: number;
}

export const BASELINE_NAME = "Baseline";
export const SYSTEM_NAME = "This system";

function row(setup: string, totals: WholeHomeTotals, measure: "costPence" | "carbonKg"): FuelRow {
  const value = measure === "costPence" ? penceToPounds : (amount: number) => amount;
  return {
    setup,
    electricity: value(totals.electricity[measure]),
    gas: totals.gas === null ? 0 : value(totals.gas[measure]),
    petrol: totals.petrol === null ? 0 : value(totals.petrol[measure]),
  };
}

export function costBySetup(comparison: BaselineComparison): FuelRow[] {
  return [
    row(BASELINE_NAME, comparison.baseline, "costPence"),
    row(SYSTEM_NAME, comparison.system, "costPence"),
  ];
}

export function carbonBySetup(comparison: BaselineComparison): FuelRow[] {
  return [
    row(BASELINE_NAME, comparison.baseline, "carbonKg"),
    row(SYSTEM_NAME, comparison.system, "carbonKg"),
  ];
}

/** One bar for a setup on its own, such as the baseline, which has nothing to be compared with. */
export function aloneBySetup(
  setup: string,
  totals: WholeHomeTotals,
  measure: "costPence" | "carbonKg",
): FuelRow[] {
  return [row(setup, totals, measure)];
}
