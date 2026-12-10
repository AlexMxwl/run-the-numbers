/**
 * Turn the finished runs of every setup into rows that can be sorted, and
 * pick each device set's best variant for a measure.
 */
import type { BaselineComparison, WholeHomeTotals } from "@rtn/domain";
import type { ScenarioResult } from "@rtn/worker";
import type { Variant } from "./permutations.ts";

/** One setup's year, counting every fuel the home uses unless a field says otherwise. */
export interface RankedRow {
  readonly variant: Variant;
  /** Electricity, gas and petrol, pence a year. */
  readonly totalCostPence: number;
  /** The part of the total for the home: everything but driving. */
  readonly homeCostPence: number;
  /** The part of the total for driving: petrol, or the EV's share of the electricity. */
  readonly transportCostPence: number;
  /**
   * Against the baseline, today's home (gas boiler, petrol car, no devices)
   * on the flat tariff: positive is cheaper. See againstBaseline.
   */
  readonly savingPence: number;
  /** Electricity, gas and petrol, kgCO2e a year. */
  readonly totalCarbonKg: number;
  readonly carbonSavedKg: number;
  /** Electricity alone: imports less export payments, pence a year. */
  readonly electricityCostPence: number;
  readonly gridImportKWh: number;
  /**
   * Average carbon intensity of the electricity the home imports, gCO2e/kWh.
   * Lower when a strategy shifts imports to cleaner hours. Null with no imports.
   */
  readonly gridIntensityGPerKWh: number | null;
}

/**
 * What driving costs a year: petrol, or for an EV its share of the
 * electricity bill. The bill is one account, so the EV is given the part of
 * it that matches its part of the electricity the home uses: a car that
 * takes a third of the kWh carries a third of the net cost, standing charge
 * and export credit included.
 */
export function transportCost(result: ScenarioResult): number {
  const { comparison } = result;
  if (comparison === undefined) return 0;
  const { annual } = result.accounts;
  const used =
    annual.applianceLoadKWh +
    annual.heatingKWh +
    annual.hotWaterKWh +
    annual.legionellaKWh +
    annual.evKWh;
  const evShare = used > 0 ? annual.evKWh / used : 0;
  return (
    (comparison.system.petrol?.costPence ?? 0) + evShare * comparison.system.electricity.costPence
  );
}

export function toRow(variant: Variant, result: ScenarioResult): RankedRow {
  const { comparison } = result;
  if (comparison === undefined) throw new Error(`Run ${variant.id} has no baseline comparison.`);
  const { annual } = result.accounts;
  const transportCostPence = transportCost(result);
  return {
    variant,
    totalCostPence: comparison.system.totalCostPence,
    homeCostPence: comparison.system.totalCostPence - transportCostPence,
    transportCostPence,
    savingPence: comparison.savingPence,
    totalCarbonKg: comparison.system.totalCarbonKg,
    carbonSavedKg: comparison.carbonSavedKg,
    electricityCostPence: annual.netCostPence,
    gridImportKWh: annual.gridImportKWh,
    gridIntensityGPerKWh:
      annual.gridImportKWh > 0 ? (annual.carbonKg * 1000) / annual.gridImportKWh : null,
  };
}

/** The baseline: today's home, with no devices, on the flat tariff. */
export function isBaseline(row: RankedRow): boolean {
  return row.variant.deviceSet.key === "none" && row.variant.tariff === "flat";
}

/**
 * Measure every row's saving against the baseline: today's home on the flat
 * tariff. Each run's own comparison uses a baseline on the run's tariff, so
 * a home that only switched tariff would show no saving, and setups on
 * different tariffs would be measured from different starting points.
 * Ranking needs one starting point, and the baseline row then reads zero.
 * Rows are returned unchanged if the baseline was not run.
 */
export function againstBaseline(rows: readonly RankedRow[]): RankedRow[] {
  const baseline = rows.find(isBaseline);
  if (baseline === undefined) return [...rows];
  return rows.map((row) => ({
    ...row,
    savingPence: baseline.totalCostPence - row.totalCostPence,
    carbonSavedKg: baseline.totalCarbonKg - row.totalCarbonKg,
  }));
}

/** The columns a ranking can be sorted by. */
export type SortKey =
  | "deviceSet"
  | "tariff"
  | "strategy"
  | "totalCostPence"
  | "savingPence"
  | "totalCarbonKg"
  | "carbonSavedKg"
  | "electricityCostPence"
  | "gridImportKWh"
  | "gridIntensityGPerKWh";

export type SortDirection = "ascending" | "descending";

export interface Sort {
  readonly key: SortKey;
  readonly direction: SortDirection;
}

/** The way a column first sorts when picked: best first, so savings go high to low. */
export function firstDirection(key: SortKey): SortDirection {
  return key === "savingPence" || key === "carbonSavedKg" ? "descending" : "ascending";
}

function value(row: RankedRow, key: SortKey): number | string | null {
  switch (key) {
    case "deviceSet":
      return row.variant.deviceSet.label;
    case "tariff":
      return row.variant.tariff;
    case "strategy":
      return row.variant.strategy ?? "";
    default:
      return row[key];
  }
}

/**
 * Sort a copy of the rows. Missing values go last either way. Ties keep the
 * order they came in, which is the order the setups were listed in.
 */
export function sortRows(rows: readonly RankedRow[], sort: Sort): RankedRow[] {
  const sign = sort.direction === "ascending" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const left = value(a.row, sort.key);
      const right = value(b.row, sort.key);
      if (left === null || right === null) {
        if (left === right) return a.index - b.index;
        return left === null ? 1 : -1;
      }
      const order =
        typeof left === "string" && typeof right === "string"
          ? left.localeCompare(right)
          : (left as number) - (right as number);
      return order !== 0 ? sign * order : a.index - b.index;
    })
    .map(({ row }) => row);
}

/** The measures a best variant can be picked on. Lower is better for each. */
export type Objective = "cost" | "carbon";

/**
 * Each device set's best variant across tariffs and strategies, in the order
 * the device sets first appear. Cost and carbon are picked separately, since
 * the cheapest and the cleanest variant of a set can differ. This is the v(S)
 * that issue #56 (Interaction Effect) compares.
 */
export function bestPerDeviceSet(rows: readonly RankedRow[], objective: Objective): RankedRow[] {
  const measure = (row: RankedRow) =>
    objective === "cost" ? row.totalCostPence : row.totalCarbonKg;
  const best = new Map<string, RankedRow>();
  for (const row of rows) {
    const key = row.variant.deviceSet.key;
    const current = best.get(key);
    if (current === undefined || measure(row) < measure(current)) best.set(key, row);
  }
  return [...best.values()];
}

/**
 * A run's comparison measured from the baseline, as the ranking measures
 * it, instead of from today's home on the run's own tariff. The charts of an
 * opened row then agree with its row.
 */
export function rebaseComparison(
  comparison: BaselineComparison,
  baseline: WholeHomeTotals,
): BaselineComparison {
  return {
    baseline,
    system: comparison.system,
    savingPence: baseline.totalCostPence - comparison.system.totalCostPence,
    carbonSavedKg: baseline.totalCarbonKg - comparison.system.totalCarbonKg,
  };
}
