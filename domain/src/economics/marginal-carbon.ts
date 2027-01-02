/**
 * Carbon counted at the margin: what a change in the home's electricity does
 * to the grid's emissions, instead of the home's share of them. Accounting
 * counts imports at the grid's average intensity, which makes a footprint,
 * and a footprint has no credit for exports. At the margin an export is
 * worth what an import costs, since each turns down, or up, the same power
 * stations, so exports are credited at the same intensity.
 *
 * The intensity is the UK Government's long-run marginal emissions factor
 * (see MarginalIntensityData). It is for a lasting change in demand, so it
 * counts the power stations built because of it as well as those turned up.
 *
 * Simplifications, on purpose for a first version:
 * - One intensity for every half-hour of a year, as the source gives no more.
 *   Moving use to another time of day then changes nothing but the battery's losses.
 * - One intensity for the whole country.
 * - Exports are credited at the factor for a home's imports, which includes
 *   losses in the networks: most are used nearby, so save those losses too.
 *
 * Only differences between two homes mean anything here: one home's total
 * is not what it emits.
 */
import type { Accounts, PeriodTotals } from "#src/accounting/accounts.ts";
import { type BaselineComparison, recountElectricity } from "#src/baseline/comparison.ts";

/** How the carbon of grid electricity is counted. */
export type CarbonAccounting = "average" | "marginal";

/** The long-run marginal intensity of grid electricity used in the home, gCO2e/kWh: one figure a year from firstYear. */
export interface MarginalIntensityData {
  readonly firstYear: number;
  readonly intensity: readonly number[];
}

/** The marginal intensity in a year, gCO2e/kWh. Years outside the data keep the nearest year's. */
export function marginalIntensity(data: MarginalIntensityData, year: number): number {
  if (data.intensity.length === 0) throw new RangeError("The marginal intensity has no data");
  const index = Math.min(Math.max(Math.round(year) - data.firstYear, 0), data.intensity.length - 1);
  return data.intensity[index]!;
}

/** The factor on the first year's marginal intensity for each year of the period, first year first. */
export function marginalCarbonFactors(
  data: MarginalIntensityData,
  startYear: number,
  periodYears: number,
): number[] {
  const first = marginalIntensity(data, startYear);
  return Array.from({ length: Math.max(1, Math.round(periodYears)) }, (_, year) =>
    first > 0 ? marginalIntensity(data, startYear + year) / first : 0,
  );
}

function atMargin(totals: PeriodTotals, kgPerKWh: number): PeriodTotals {
  const exportCarbonCreditKg = totals.gridExportKWh * kgPerKWh;
  return {
    ...totals,
    carbonKg: totals.gridImportKWh * kgPerKWh - exportCarbonCreditKg,
    exportCarbonCreditKg,
    heatImportCarbonKg: totals.heatImportKWh * kgPerKWh,
    evImportCarbonKg: totals.evImportKWh * kgPerKWh,
  };
}

/** A run's accounts with its electricity's carbon counted at a marginal intensity. */
export function marginalAccounts(accounts: Accounts, gPerKWh: number): Accounts {
  const kgPerKWh = gPerKWh / 1000;
  return {
    ...accounts,
    monthly: accounts.monthly.map((month) => atMargin(month, kgPerKWh)),
    annual: atMargin(accounts.annual, kgPerKWh),
  };
}

/**
 * A comparison with both sides' electricity counted at a marginal intensity.
 * Gas and petrol stay as they are: burning one more kWh emits what each kWh does.
 *
 * @param accounts The system's own, from marginalAccounts at the same intensity.
 */
export function marginalComparison(
  comparison: BaselineComparison,
  accounts: Accounts,
  gPerKWh: number,
): BaselineComparison {
  const kgPerKWh = gPerKWh / 1000;
  // The baseline has no solar or battery, so exports nothing.
  const { electricity } = comparison.baseline;
  const baseline = recountElectricity(
    comparison.baseline,
    electricity.monthlyAmount.map((kWh) => kWh * kgPerKWh),
  );
  const system = recountElectricity(
    comparison.system,
    accounts.monthly.map((month) => month.carbonKg),
  );
  return {
    ...comparison,
    baseline,
    system,
    carbonSavedKg: baseline.totalCarbonKg - system.totalCarbonKg,
  };
}
