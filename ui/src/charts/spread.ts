/**
 * How a figure varies from one year of weather to the next: the five numbers
 * a box and whisker plot draws, and the average the table and other charts
 * show. Money in pounds, carbon in kgCO2e, energy in kWh.
 */
import { type WholeHomeTotals, consumptionKWh } from "@rtn/domain";
import type { ScenarioResult } from "@rtn/worker";
import { penceToPounds } from "#src/format.ts";
import { BASELINE_NAME, SYSTEM_NAME } from "./comparison.ts";

export interface Spread {
  /** The lowest year. */
  readonly min: number;
  /** A quarter of the years are at or below this. */
  readonly lowerQuartile: number;
  readonly median: number;
  /** Three quarters of the years are at or below this. */
  readonly upperQuartile: number;
  /** The highest year. */
  readonly max: number;
  /** The average year, as the table shows. */
  readonly mean: number;
  /** How many years it is drawn from. */
  readonly years: number;
}

/** One box in a plot: what it is, and its spread. */
export interface SpreadRow extends Spread {
  readonly label: string;
}

/**
 * The value a share of the way through sorted values, interpolating between
 * the two nearest (the same rule as a spreadsheet's QUARTILE.INC).
 */
function quantile(sorted: readonly number[], share: number): number {
  const at = (sorted.length - 1) * share;
  const below = Math.floor(at);
  const above = Math.ceil(at);
  return sorted[below]! + (sorted[above]! - sorted[below]!) * (at - below);
}

/** The spread of one figure over the years. */
export function spreadOf(values: readonly number[]): Spread {
  if (values.length === 0) throw new Error("Cannot spread no values.");
  const sorted = [...values].sort((a, b) => a - b);
  return {
    min: sorted[0]!,
    lowerQuartile: quantile(sorted, 0.25),
    median: quantile(sorted, 0.5),
    upperQuartile: quantile(sorted, 0.75),
    max: sorted[sorted.length - 1]!,
    mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    years: values.length,
  };
}

/** Each year's whole-home totals: every fuel the setup uses. */
function wholeHome(years: readonly ScenarioResult[]): WholeHomeTotals[] {
  return years.map((year) => {
    if (year.comparison === undefined)
      throw new Error(`Run ${year.id} has no baseline comparison.`);
    return year.comparison.system;
  });
}

const costPounds = (totals: WholeHomeTotals) => penceToPounds(totals.totalCostPence);
const carbonKg = (totals: WholeHomeTotals) => totals.totalCarbonKg;

/**
 * One box for the setup and, unless it is the baseline itself, one for the
 * baseline over the same years of weather, so the two spreads can be compared.
 */
function againstBaseline(
  years: readonly ScenarioResult[],
  baselineYears: readonly ScenarioResult[] | undefined,
  measure: (totals: WholeHomeTotals) => number,
): SpreadRow[] {
  const rows: SpreadRow[] = [];
  if (baselineYears !== undefined) {
    rows.push({ label: BASELINE_NAME, ...spreadOf(wholeHome(baselineYears).map(measure)) });
  }
  rows.push({ label: SYSTEM_NAME, ...spreadOf(wholeHome(years).map(measure)) });
  return rows;
}

/** Net energy expenditure per year, electricity, gas and petrol, in pounds. */
export function costSpread(
  years: readonly ScenarioResult[],
  baselineYears?: readonly ScenarioResult[],
): SpreadRow[] {
  return againstBaseline(years, baselineYears, costPounds);
}

/** Carbon emissions per year, electricity, gas and petrol, in kgCO2e. */
export function carbonSpread(
  years: readonly ScenarioResult[],
  baselineYears?: readonly ScenarioResult[],
): SpreadRow[] {
  return againstBaseline(years, baselineYears, carbonKg);
}

export const USE_NAME = "Use";
export const GENERATION_NAME = "Solar generation";

/**
 * Electricity the home and the EV use in a year, and, with solar, what the
 * panels generate, in kWh. Generation is left out when there is none.
 */
export function electricitySpread(years: readonly ScenarioResult[]): SpreadRow[] {
  const use = {
    label: USE_NAME,
    ...spreadOf(years.map((year) => consumptionKWh(year.accounts.annual))),
  };
  const generated = years.map((year) => year.accounts.annual.solarKWh);
  return generated.some((kWh) => kWh > 0)
    ? [use, { label: GENERATION_NAME, ...spreadOf(generated) }]
    : [use];
}
