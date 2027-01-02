/**
 * How a yearly figure varies with the weather: the average year the table
 * and charts show, the best and worst of the years run, and the quartiles a
 * box and whisker plot draws. Money in pounds, carbon in kgCO2e, energy in kWh.
 */
import { type WholeHomeTotals, consumptionKWh, solarSuppliedKWh } from "@rtn/domain";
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

/** One setup's spread, named as in the yearly charts so the two can be matched. */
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
 * The baseline over the same years of weather, when there is one to compare
 * with, then the setup: the order of the bars in the yearly chart.
 */
function againstBaseline(
  years: readonly ScenarioResult[],
  baselineYears: readonly ScenarioResult[] | undefined,
  measure: (totals: WholeHomeTotals) => number,
  name: string,
): SpreadRow[] {
  const rows: SpreadRow[] = [];
  if (baselineYears !== undefined) {
    rows.push({ label: BASELINE_NAME, ...spreadOf(wholeHome(baselineYears).map(measure)) });
  }
  rows.push({ label: name, ...spreadOf(wholeHome(years).map(measure)) });
  return rows;
}

/** Net energy expenditure per year, electricity, gas and petrol, in pounds. */
export function costSpread(
  years: readonly ScenarioResult[],
  baselineYears?: readonly ScenarioResult[],
  /** What to call the setup: the baseline's own row is named as the baseline. */
  name: string = SYSTEM_NAME,
): SpreadRow[] {
  return againstBaseline(years, baselineYears, costPounds, name);
}

/** Carbon emissions per year, electricity, gas and petrol, in kgCO2e. */
export function carbonSpread(
  years: readonly ScenarioResult[],
  baselineYears?: readonly ScenarioResult[],
  /** What to call the setup: the baseline's own row is named as the baseline. */
  name: string = SYSTEM_NAME,
): SpreadRow[] {
  return againstBaseline(years, baselineYears, carbonKg, name);
}

/** Electricity the home and the EV use in a year, kWh. */
export function useSpread(years: readonly ScenarioResult[]): Spread {
  return spreadOf(years.map((year) => consumptionKWh(year.accounts.annual)));
}

/** What the solar panels supply in a year, straight into a DC-coupled battery included, kWh; undefined without solar. */
export function generationSpread(years: readonly ScenarioResult[]): Spread | undefined {
  const generated = years.map((year) => solarSuppliedKWh(year.accounts.annual));
  return generated.some((kWh) => kWh > 0) ? spreadOf(generated) : undefined;
}

export const USE_NAME = "Electricity use";
export const GENERATION_NAME = "Solar generation";

/** Use and, with solar, generation, as boxes to plot side by side. */
export function electricitySpread(years: readonly ScenarioResult[]): SpreadRow[] {
  const generation = generationSpread(years);
  return [
    { label: USE_NAME, ...useSpread(years) },
    ...(generation === undefined ? [] : [{ label: GENERATION_NAME, ...generation }]),
  ];
}
