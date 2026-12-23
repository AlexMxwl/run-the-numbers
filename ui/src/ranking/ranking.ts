/**
 * Turn the finished runs of every setup into rows that can be sorted, and
 * pick each device set's best variant for a measure.
 */
import {
  type BaselineComparison,
  type DeviceSizes,
  type EmbodiedCarbonParams,
  type FuelPrices,
  type LifecycleCarbon,
  type LifetimeCostParams,
  type LifetimeCosts,
  type WholeHomeTotals,
  consumptionKWh,
  heatingElectricityKWh,
  lifecycleCarbon,
  lifetimeCosts,
  selfSuppliedKWh,
} from "@rtn/domain";
import type { Variant } from "./permutations.ts";
import { type YearFigures, type YearsResult, repriceYears } from "./years.ts";

/** A figure for the year split between the home and driving; the two add up to its total. */
export interface Parts {
  /** Everything but driving. */
  readonly home: number;
  /** Driving: petrol, or the EV's share of the electricity. */
  readonly transport: number;
}

/** Electricity split by what it is used for; the three add up to the total. */
export interface LoadParts {
  /** Everyday use: appliances and lighting. */
  readonly appliances: number;
  /** The heat pump, and the immersion heater's legionella cycles. */
  readonly heating: number;
  /** The EV's charging. */
  readonly transport: number;
}

/** A year's useful energy of one kind, and the part the home's own solar supplied, kWh. */
export interface EnergyUse {
  readonly usedKWh: number;
  readonly selfSuppliedKWh: number;
}

/**
 * The energy put to use in a year, measured where it is used rather than as
 * fuel: electricity for appliances, the heat the home needs, and driving at
 * a reference energy per km. The same home needs the same whatever its
 * devices, so setups are compared on the same footing.
 */
export interface EndUse {
  readonly appliances: EnergyUse;
  /** Heat delivered for space heating and hot water, by the heat pump or the gas boiler. */
  readonly heating: EnergyUse;
  /** Kilometres driven times the EV's kWh per km, by EV or petrol car. Null when driving is left out. */
  readonly transport: EnergyUse | null;
  readonly total: EnergyUse;
}

const minus = (a: Parts, b: Parts): Parts => ({
  home: a.home - b.home,
  transport: a.transport - b.transport,
});

/** One setup's year, counting every fuel the home uses unless a field says otherwise. */
export interface RankedRow {
  readonly variant: Variant;
  /** Electricity, gas and petrol, pence a year. */
  readonly totalCostPence: number;
  readonly costParts: Parts;
  /**
   * Against the baseline, today's home (gas boiler, petrol car, no devices)
   * on the flat tariff: positive is cheaper. See againstBaseline.
   */
  readonly savingPence: number;
  readonly savingParts: Parts;
  /** Electricity, gas and petrol, kgCO2e a year. */
  readonly totalCarbonKg: number;
  readonly carbonParts: Parts;
  readonly carbonSavedKg: number;
  readonly carbonSavedParts: Parts;
  /** The carbon of the electricity imported, kgCO2e a year: the part a cleaner grid cuts. */
  readonly gridCarbonKg: number;
  /** The same for the baseline the saving is measured from. See againstBaseline. */
  readonly baselineGridCarbonKg: number;
  /** Electricity alone: imports less export payments, pence a year. */
  readonly electricityCostPence: number;
  readonly gridImportKWh: number;
  /** What the imports were used for, as for self-consumption: see gridParts. */
  readonly gridImportParts: LoadParts;
  /**
   * Average carbon intensity of the electricity the home imports, gCO2e/kWh.
   * Lower when a strategy shifts imports to cleaner hours. Null with no imports.
   */
  readonly gridIntensityGPerKWh: number | null;
  readonly gridExportKWh: number;
  /** All the home's: the EV only charges, so none of the export is driving's. */
  readonly gridExportParts: Parts;
  /**
   * Electricity the home and the EV use that did not come from the grid: what
   * the home's own solar, directly or through the battery, supplied.
   */
  readonly selfConsumedKWh: number;
  /** What it was used for, step by step: see solarShareOfLoads. */
  readonly selfConsumedParts: LoadParts;
  /** Electricity the home and the EV use, whatever its source. */
  readonly consumptionKWh: number;
  readonly consumptionParts: LoadParts;
  /** Heat the home needs for space heating and hot water, kWh: see heatDemand. */
  readonly heatDeliveredKWh: number;
  /** The part of it the home's own solar supplied: the heat pump's own share of the heat it delivered. */
  readonly heatSelfSuppliedKWh: number;
  /** Useful energy and the home's own share of it. Null until worked out: see withEndUse. */
  readonly endUse: EndUse | null;
  /**
   * Share of the useful energy, electricity, heat and driving together, that
   * the home's own solar supplied, 0 to 1. Null until worked out, or if none is used.
   */
  readonly selfSufficiency: number | null;
  /**
   * Upfront cost, payback and savings over the years compared. Null until
   * worked out from the costs, which can change without a new run: see withLifetimeCosts.
   */
  readonly lifetime: LifetimeCosts | null;
  /**
   * Upfront, lifetime and saved carbon over the same years, counting the
   * carbon of making the devices. Null until worked out: see withLifecycleCarbon.
   */
  readonly lifecycle: LifecycleCarbon | null;
}

/**
 * The EV's share of the electricity the home uses. The bill and the grid's
 * carbon are one account, so the EV is given this share of each: a car that
 * takes a third of the kWh carries a third of the net cost (standing charge
 * and export credit included) and of the import carbon.
 */
function evShare(result: YearFigures): number {
  const used = consumption(result);
  return used > 0 ? result.accounts.annual.evKWh / used : 0;
}

/** Split a whole-home total into the home and driving, given the EV's share of the electricity. */
function split(totals: WholeHomeTotals, share: number, measure: "costPence" | "carbonKg"): Parts {
  const transport = (totals.petrol?.[measure] ?? 0) + share * totals.electricity[measure];
  const total = measure === "costPence" ? totals.totalCostPence : totals.totalCarbonKg;
  return { home: total - transport, transport };
}

export function toRow(variant: Variant, result: YearFigures): RankedRow {
  const { comparison } = result;
  if (comparison === undefined) throw new Error(`Run ${variant.id} has no baseline comparison.`);
  const { annual } = result.accounts;
  const share = evShare(result);
  const used = consumption(result);
  // Tagged step by step, so a battery filled from the grid gives back grid electricity, not the home's own.
  const selfSupplied = selfSuppliedKWh(annual);
  const costParts = split(comparison.system, share, "costPence");
  const carbonParts = split(comparison.system, share, "carbonKg");
  // The run's own baseline drives on petrol, so none of its electricity is for driving.
  const baselineCost = split(comparison.baseline, 0, "costPence");
  const baselineCarbon = split(comparison.baseline, 0, "carbonKg");
  return {
    variant,
    totalCostPence: comparison.system.totalCostPence,
    costParts,
    savingPence: comparison.savingPence,
    savingParts: minus(baselineCost, costParts),
    totalCarbonKg: comparison.system.totalCarbonKg,
    carbonParts,
    carbonSavedKg: comparison.carbonSavedKg,
    carbonSavedParts: minus(baselineCarbon, carbonParts),
    gridCarbonKg: comparison.system.electricity.carbonKg,
    baselineGridCarbonKg: comparison.baseline.electricity.carbonKg,
    electricityCostPence: annual.netCostPence,
    gridImportKWh: annual.gridImportKWh,
    gridImportParts: gridParts(annual),
    gridIntensityGPerKWh:
      annual.gridImportKWh > 0 ? (annual.carbonKg * 1000) / annual.gridImportKWh : null,
    gridExportKWh: annual.gridExportKWh,
    gridExportParts: { home: annual.gridExportKWh, transport: 0 },
    selfConsumedKWh: selfSupplied,
    selfConsumedParts: {
      appliances: annual.applianceSelfSuppliedKWh,
      heating: annual.heatingSelfSuppliedKWh,
      transport: annual.evSelfSuppliedKWh,
    },
    consumptionKWh: used,
    consumptionParts: {
      appliances: annual.applianceLoadKWh,
      heating: heatingElectricityKWh(annual),
      transport: annual.evKWh,
    },
    heatDeliveredKWh: heatDemand(result),
    heatSelfSuppliedKWh: variant.deviceSet.devices.heatPump
      ? heatDemand(result) * shareOf(annual.heatSelfSuppliedKWh, annual.heatDeliveredKWh)
      : 0,
    endUse: null,
    selfSufficiency: null,
    lifetime: null,
    lifecycle: null,
  };
}

/**
 * A ranking's rows and results with gas and petrol priced at `prices`, from
 * the fuel each run burned, so changing a fuel price needs no new run. The
 * rows are measured against the baseline again, as after a run.
 */
export function withFuelPrices(
  rows: readonly RankedRow[],
  results: ReadonlyMap<string, YearsResult>,
  prices: FuelPrices,
): { rows: RankedRow[]; results: Map<string, YearsResult> } {
  const priced = new Map([...results].map(([id, result]) => [id, repriceYears(result, prices)]));
  return {
    rows: againstBaseline(
      rows.map((row) => {
        const result = priced.get(row.variant.id);
        return result === undefined ? row : toRow(row.variant, result);
      }),
    ),
    results: priced,
  };
}

/**
 * Grid import split as consumption is: each use's electricity that the grid
 * supplied, step by step. Imports that went into the battery and did not come
 * back out to a use, so went to its losses or export, are shared among the
 * uses in proportion, so the three add up to the imports.
 */
function gridParts(annual: YearFigures["accounts"]["annual"]): LoadParts {
  const appliances = annual.applianceLoadKWh - annual.applianceSelfSuppliedKWh;
  const heating = heatingElectricityKWh(annual) - annual.heatingSelfSuppliedKWh;
  const transport = annual.evKWh - annual.evSelfSuppliedKWh;
  const used = appliances + heating + transport;
  const scale = used > 0 ? annual.gridImportKWh / used : 0;
  return { appliances: appliances * scale, heating: heating * scale, transport: transport * scale };
}

/**
 * The heat the home needs in a year, for space heating and hot water: what
 * the baseline's gas boiler delivers. A heat pump delivers a little more
 * when it pre-heats or tops up the tank on spare solar, but that heat only
 * shifts when the home is warmed, so it is not counted as more use: every
 * setup of the home needs the same heat, and only its share differs.
 */
const heatDemand = (result: YearFigures): number =>
  result.comparison?.baseline.gas?.heatDeliveredKWh ?? 0;

const shareOf = (part: number, whole: number) => (whole > 0 ? part / whole : 0);

/** Electricity the home and the EV use in a year, kWh. */
const consumption = (result: YearFigures): number => consumptionKWh(result.accounts.annual);

/**
 * Each row with its upfront cost, payback and savings over the years
 * compared, from its yearly saving against the baseline. Run after
 * againstBaseline, so every row is measured from the same starting point.
 */
export function withLifetimeCosts(
  rows: readonly RankedRow[],
  params: LifetimeCostParams,
  drivingKmPerYear = 0,
): RankedRow[] {
  return rows.map((row) => ({
    ...row,
    lifetime: lifetimeCosts(
      params,
      row.variant.deviceSet.devices,
      row.savingPence,
      drivingKmPerYear,
    ),
  }));
}

const use = (usedKWh: number, selfSuppliedKWh: number): EnergyUse => ({
  usedKWh,
  selfSuppliedKWh,
});

/**
 * Each row with its useful energy, and the share of it the home's own solar
 * supplied: its self-sufficiency.
 *
 * Driving counts the same energy whether it is done by EV or petrol car: the
 * kilometres times the EV's energy per km. An EV's driving is the home's own
 * in the same share as its charging, losses included; a petrol car's never is.
 *
 * @param drivingKWh Useful energy of a year's driving, or null to leave
 *   driving out, when no EV is on offer.
 */
export function withEndUse(rows: readonly RankedRow[], drivingKWh: number | null): RankedRow[] {
  return rows.map((row) => {
    const appliances = use(row.consumptionParts.appliances, row.selfConsumedParts.appliances);
    const heating = use(row.heatDeliveredKWh, row.heatSelfSuppliedKWh);
    const evCharged = row.consumptionParts.transport;
    const transport =
      drivingKWh === null
        ? null
        : use(
            drivingKWh,
            row.variant.deviceSet.devices.ev && evCharged > 0
              ? (drivingKWh * row.selfConsumedParts.transport) / evCharged
              : 0,
          );
    const parts = [appliances, heating, ...(transport === null ? [] : [transport])];
    const total = use(
      parts.reduce((sum, part) => sum + part.usedKWh, 0),
      parts.reduce((sum, part) => sum + part.selfSuppliedKWh, 0),
    );
    return {
      ...row,
      endUse: { appliances, heating, transport, total },
      selfSufficiency: total.usedKWh > 0 ? total.selfSuppliedKWh / total.usedKWh : null,
    };
  });
}

/**
 * Each row with its carbon over the years compared: the carbon of making its
 * devices and replacing them, and its yearly carbon repeated, against the
 * baseline's. Run after againstBaseline, so the baseline's yearly carbon is
 * the row's own plus what it saves.
 *
 * @param drives Whether driving is counted: only when an EV is on offer.
 * @param gridFactors The factor on the grid's carbon for each year compared:
 *   see gridCarbonFactors. Gas and petrol stay as they are.
 */
export function withLifecycleCarbon(
  rows: readonly RankedRow[],
  embodied: EmbodiedCarbonParams,
  costs: LifetimeCostParams,
  sizes: DeviceSizes,
  drives: boolean,
  gridFactors: readonly number[],
): RankedRow[] {
  return rows.map((row) => ({
    ...row,
    lifecycle: lifecycleCarbon(
      embodied,
      costs,
      row.variant.deviceSet.devices,
      sizes,
      row.totalCarbonKg,
      row.totalCarbonKg + row.carbonSavedKg,
      drives,
      { gridKg: row.gridCarbonKg, baselineGridKg: row.baselineGridCarbonKg, factors: gridFactors },
    ),
  }));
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
    savingParts: minus(baseline.costParts, row.costParts),
    carbonSavedKg: baseline.totalCarbonKg - row.totalCarbonKg,
    carbonSavedParts: minus(baseline.carbonParts, row.carbonParts),
    baselineGridCarbonKg: baseline.gridCarbonKg,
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
  | "gridIntensityGPerKWh"
  | "gridExportKWh"
  | "selfConsumedKWh"
  | "consumptionKWh"
  | "selfSufficiency"
  | "upfrontPounds"
  | "paybackYears"
  | "netSavingPounds"
  | "upfrontCarbonKg"
  | "lifetimeReductionKg"
  | "carbonPaybackYears";

export type SortDirection = "ascending" | "descending";

export interface Sort {
  readonly key: SortKey;
  readonly direction: SortDirection;
}

/** Columns where more is better, so they first sort high to low. */
const MORE_IS_BETTER: readonly SortKey[] = [
  "savingPence",
  "carbonSavedKg",
  "selfConsumedKWh",
  "selfSufficiency",
  "netSavingPounds",
  "lifetimeReductionKg",
];

/** The way a column first sorts when picked: best first, so savings go high to low. */
export function firstDirection(key: SortKey): SortDirection {
  return MORE_IS_BETTER.includes(key) ? "descending" : "ascending";
}

function value(row: RankedRow, key: SortKey): number | string | null {
  switch (key) {
    case "deviceSet":
      return row.variant.deviceSet.label;
    case "tariff":
      return row.variant.tariff;
    case "strategy":
      return row.variant.strategy ?? "";
    case "upfrontPounds":
      return row.lifetime?.upfrontPounds ?? null;
    case "paybackYears":
      return paybackSortValue(row);
    case "netSavingPounds":
      return row.lifetime?.netSavingPounds ?? null;
    case "upfrontCarbonKg":
      return row.lifecycle?.upfrontKg ?? null;
    case "lifetimeReductionKg":
      return row.lifecycle?.reductionKg ?? null;
    case "carbonPaybackYears":
      return carbonPaybackSortValue(row);
    default:
      return row[key];
  }
}

/**
 * Payback as a number to sort on. A row that does not pay back within the
 * period has no payback in years, but it is not missing: it sorts as longer
 * than any payback in years, and "Never" (no saving at all) as longer still,
 * so the slowest come first when sorted descending.
 */
function paybackSortValue(row: RankedRow): number | null {
  if (row.lifetime === null) return null;
  if (row.lifetime.paybackYears !== null) return row.lifetime.paybackYears;
  return row.savingPence > 0 ? Number.MAX_VALUE : Number.POSITIVE_INFINITY;
}

/** Carbon payback to sort on, as for payback: past the period, then never, sort last. */
function carbonPaybackSortValue(row: RankedRow): number | null {
  if (row.lifecycle === null) return null;
  if (row.lifecycle.paybackYears !== null) return row.lifecycle.paybackYears;
  return row.carbonSavedKg > 0 ? Number.MAX_VALUE : Number.POSITIVE_INFINITY;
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
          : compareNumbers(left as number, right as number);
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

/** Compare two numbers, infinities included (Infinity − Infinity is NaN, not 0). */
function compareNumbers(left: number, right: number): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
