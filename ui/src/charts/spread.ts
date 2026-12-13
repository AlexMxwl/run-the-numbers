/**
 * How a yearly figure varies with the weather: the average year the table
 * and charts show, and the best and worst of the years run. Money in pounds,
 * carbon in kgCO2e, energy in kWh.
 */
import { type WholeHomeTotals, consumptionKWh } from "@rtn/domain";
import type { ScenarioResult } from "@rtn/worker";
import { penceToPounds } from "#src/format.ts";
import { BASELINE_NAME, SYSTEM_NAME } from "./comparison.ts";

export interface Spread {
  /** The lowest year. */
  readonly min: number;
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

/** The spread of one figure over the years. */
export function spreadOf(values: readonly number[]): Spread {
  if (values.length === 0) throw new Error("Cannot spread no values.");
  return {
    min: Math.min(...values),
    max: Math.max(...values),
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

/** Electricity the home and the EV use in a year, kWh. */
export function useSpread(years: readonly ScenarioResult[]): Spread {
  return spreadOf(years.map((year) => consumptionKWh(year.accounts.annual)));
}

/** What the solar panels generate in a year, kWh; undefined without solar. */
export function generationSpread(years: readonly ScenarioResult[]): Spread | undefined {
  const generated = years.map((year) => year.accounts.annual.solarKWh);
  return generated.some((kWh) => kWh > 0) ? spreadOf(generated) : undefined;
}
