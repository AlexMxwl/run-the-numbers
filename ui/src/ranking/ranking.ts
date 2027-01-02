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
  type PeriodTotals,
  type WholeHomeTotals,
  WEEKDAYS_PER_YEAR,
  gridCarbonFactors,
  consumptionKWh,
  lifecycleCarbon,
  lifetimeCosts,
  selfSuppliedKWh,
} from "@rtn/domain";
import type { Cooker, DeviceSelection } from "@rtn/domain";
import { type Inputs, deviceSizes, switchesCooking } from "#src/inputs/inputs.ts";
import type { Variant } from "./permutations.ts";
import type { RowSizing } from "./sizing.ts";
import { type YearFigures, type YearsResult, repriceYears } from "./years.ts";

/** A figure for the year split by what it is for; the three add up to its total. */
export interface Parts {
  /** Lights, appliances and electric cooking, with the standing charge and export payments. */
  readonly electricity: number;
  /** Space heating and hot water, on gas or electricity, and any other gas: cooking and its standing charge. */
  readonly heating: number;
  /** Driving: petrol, or the electricity imported for the EV. */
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
  electricity: a.electricity - b.electricity,
  heating: a.heating - b.heating,
  transport: a.transport - b.transport,
});

/** The parts of a total, given heating's and transport's: electricity is the rest. */
const partsOf = (total: number, heating: number, transport: number): Parts => ({
  electricity: total - heating - transport,
  heating,
  transport,
});

/** One setup's year, counting every fuel the home uses unless a field says otherwise. */
export interface RankedRow {
  readonly variant: Variant;
  /** Electricity, gas and petrol, pence a year. */
  readonly totalCostPence: number;
  readonly costParts: Parts;
  /**
   * Against the baseline, today's home (gas boiler, petrol vehicle, no devices)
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
  /** The parts of the imports for heating and the EV, which their cost and carbon come from. Electricity's includes what fills the battery. */
  readonly gridImportParts: Parts;
  /**
   * Average carbon intensity of the electricity the home imports, gCO2e/kWh.
   * Lower when a strategy shifts imports to cleaner hours. Null with no imports.
   */
  readonly gridIntensityGPerKWh: number | null;
  readonly gridExportKWh: number;
  /** All electricity's: heating and the EV only draw power. */
  readonly gridExportParts: Parts;
  /**
   * Electricity the home and the EV use that did not come from the grid: what
   * the home's own solar, directly or through the battery, supplied.
   */
  readonly selfConsumedKWh: number;
  /** Each part is what was used without importing it: see splitSelfSupplied. */
  readonly selfConsumedParts: Parts;
  /** Electricity the home and the EV use, whatever its source. */
  readonly consumptionKWh: number;
  /** Exact: the heat pump and immersion heater, the EV's own charging, and everything else. */
  readonly consumptionParts: Parts;
  /** Electricity each use took from the home's own solar, step by step: see solarShareOfLoads. */
  readonly solarParts: LoadParts;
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
  /**
   * With a battery: how the setup fared at each size tried, and whether this
   * row is its best-value size, its lowest-carbon size or both. Set by
   * withBatterySizes.
   */
  readonly sizing?: RowSizing;
}

/**
 * Split a whole-home total by what it is for. Electricity for heating and the
 * EV counts at the price and carbon it was imported at, half-hour by
 * half-hour. The electricity standing charge and export credit are no
 * device's, so stay with lights and appliances.
 */
function split(
  totals: WholeHomeTotals,
  imported: { readonly heating: number; readonly transport: number },
  measure: "costPence" | "carbonKg",
): Parts {
  return partsOf(
    measure === "costPence" ? totals.totalCostPence : totals.totalCarbonKg,
    (totals.gas?.[measure] ?? 0) + imported.heating,
    (totals.petrol?.[measure] ?? 0) + imported.transport,
  );
}

/**
 * Self-supplied electricity split the same way, by how much each used without
 * importing it. With a battery filled from the grid those add up to more than
 * the home's own solar supplied, so each is its share of the total.
 */
function splitSelfSupplied(annual: PeriodTotals, total: number): Parts {
  const heating = heatKWh(annual) - annual.heatImportKWh;
  const transport = annual.evKWh - annual.evImportKWh;
  const notImported = consumptionKWh(annual) - (annual.gridImportKWh - annual.batteryImportKWh);
  const share = notImported > 0 ? total / notImported : 0;
  return partsOf(total, heating * share, transport * share);
}

/** Electricity for space heating and hot water, the immersion heater included, kWh. */
const heatKWh = (annual: PeriodTotals): number =>
  annual.heatingKWh + annual.hotWaterKWh + annual.legionellaKWh;

export function toRow(variant: Variant, result: YearFigures): RankedRow {
  const { comparison } = result;
  if (comparison === undefined) throw new Error(`Run ${variant.id} has no baseline comparison.`);
  const { annual } = result.accounts;
  const used = consumption(result);
  // Tagged step by step, so a battery filled from the grid gives back grid electricity, not the home's own.
  const selfSupplied = selfSuppliedKWh(annual);
  const costParts = split(
    comparison.system,
    { heating: annual.heatImportCostPence, transport: annual.evImportCostPence },
    "costPence",
  );
  const carbonParts = split(
    comparison.system,
    { heating: annual.heatImportCarbonKg, transport: annual.evImportCarbonKg },
    "carbonKg",
  );
  // The run's own baseline heats with gas and drives on petrol, so none of its electricity is for either.
  const none = { heating: 0, transport: 0 };
  const baselineCost = split(comparison.baseline, none, "costPence");
  const baselineCarbon = split(comparison.baseline, none, "carbonKg");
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
    gridImportParts: partsOf(annual.gridImportKWh, annual.heatImportKWh, annual.evImportKWh),
    gridIntensityGPerKWh:
      annual.gridImportKWh > 0 ? (annual.carbonKg * 1000) / annual.gridImportKWh : null,
    gridExportKWh: annual.gridExportKWh,
    gridExportParts: partsOf(annual.gridExportKWh, 0, 0),
    selfConsumedKWh: selfSupplied,
    selfConsumedParts: splitSelfSupplied(annual, selfSupplied),
    consumptionKWh: used,
    consumptionParts: partsOf(used, heatKWh(annual), annual.evKWh),
    solarParts: {
      appliances: annual.applianceSelfSuppliedKWh,
      heating: annual.heatingSelfSuppliedKWh,
      transport: annual.evSelfSuppliedKWh,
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
 *
 * @param batteryKWh The battery's capacity, which its price depends on, for a
 *   row not run at a size of its own (see Variant.batteryKWh).
 * @param cookerReplaced Today's cooker, if a set of devices also moves the home
 *   from it to electric cooking, and so pays for that. Null if it does not: see
 *   switchesCooking.
 */
export function withLifetimeCosts(
  rows: readonly RankedRow[],
  params: LifetimeCostParams,
  batteryKWh: number,
  drivingKmPerYear = 0,
  cookerReplaced: (devices: DeviceSelection) => Cooker | null = () => null,
): RankedRow[] {
  return rows.map((row) => ({
    ...row,
    lifetime: lifetimeCosts(
      params,
      row.variant.deviceSet.devices,
      row.variant.batteryKWh ?? batteryKWh,
      row.savingPence,
      drivingKmPerYear,
      cookerReplaced(row.variant.deviceSet.devices),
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
 * Cooking counts the same way: what an electric cooker uses to cook the
 * year's meals, whatever the home cooks on. Gas burned for cooking is none of
 * the home's own; any electricity a cooker uses counts in its solar share.
 *
 * @param drivingKWh Useful energy of a year's driving, or null to leave
 *   driving out, when no EV is on offer.
 * @param cooking The electricity a row's own cooker uses in a year, and what
 *   an electric cooker would use for the same meals, kWh.
 */
export function withEndUse(
  rows: readonly RankedRow[],
  drivingKWh: number | null,
  cooking: (row: RankedRow) => { readonly usedKWh: number; readonly electricKWh: number } = () => ({
    usedKWh: 0,
    electricKWh: 0,
  }),
): RankedRow[] {
  return rows.map((row) => {
    const cooked = cooking(row);
    const appliances = use(
      row.consumptionParts.electricity - cooked.usedKWh + cooked.electricKWh,
      row.solarParts.appliances,
    );
    const heating = use(row.heatDeliveredKWh, row.heatSelfSuppliedKWh);
    const evCharged = row.consumptionParts.transport;
    const transport =
      drivingKWh === null
        ? null
        : use(
            drivingKWh,
            row.variant.deviceSet.devices.ev && evCharged > 0
              ? (drivingKWh * row.solarParts.transport) / evCharged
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
 * @param sizes The devices' sizes; a row's own battery size, where it has one, replaces the battery's.
 * @param drives Whether driving is counted: only when an EV is on offer.
 * @param gridFactors The factor on the grid's carbon for each year compared:
 *   see gridCarbonFactors. Gas and petrol stay as they are.
 * @param cookerReplaced As for withLifetimeCosts.
 */
export function withLifecycleCarbon(
  rows: readonly RankedRow[],
  embodied: EmbodiedCarbonParams,
  costs: LifetimeCostParams,
  sizes: DeviceSizes,
  drives: boolean,
  gridFactors: readonly number[],
  cookerReplaced: (devices: DeviceSelection) => Cooker | null = () => null,
): RankedRow[] {
  return rows.map((row) => ({
    ...row,
    lifecycle: lifecycleCarbon(
      embodied,
      costs,
      row.variant.deviceSet.devices,
      { ...sizes, batteryKWh: row.variant.batteryKWh ?? sizes.batteryKWh },
      row.totalCarbonKg,
      row.totalCarbonKg + row.carbonSavedKg,
      drives,
      { gridKg: row.gridCarbonKg, baselineGridKg: row.baselineGridCarbonKg, factors: gridFactors },
      cookerReplaced(row.variant.deviceSet.devices),
    ),
  }));
}

/**
 * What the home's cooker uses in a year, and what an electric one would use
 * to cook the same meals: cooking's useful energy, whichever it cooks on.
 */
function cookingEnergy(inputs: Inputs, devices: DeviceSelection) {
  const { cooking } = inputs.applianceLoad;
  const cooker = switchesCooking(inputs, devices) ? "electric" : cooking.today;
  return {
    usedKWh: cooking.energy[cooker].electricKWh,
    electricKWh: cooking.energy.electric.electricKWh,
  };
}

/**
 * Each row with its useful energy, its costs and its carbon over the years
 * compared, from the page's settings as they are now: changing a price or an
 * embodied carbon figure needs no new run. Rows come priced for gas and
 * petrol (see withFuelPrices), so measured against the baseline. A row run
 * with a battery of its own size is costed and counted at that size.
 */
export function withLifetimeFigures(rows: readonly RankedRow[], inputs: Inputs): RankedRow[] {
  // Device sets with an EV are only run when it is on offer; without one, driving is left out.
  const transportShown = rows.some((row) => row.variant.deviceSet.devices.ev);
  /** Today's cooker, for the setups that switch from it to electric cooking. */
  const cookerReplaced = (devices: DeviceSelection) =>
    switchesCooking(inputs, devices) ? inputs.applianceLoad.cooking.today : null;
  // Embodied carbon too: it is counted over the same years as the costs.
  return withLifecycleCarbon(
    withLifetimeCosts(
      // Useful energy too: driving at the EV's energy per km, whichever car does it.
      withEndUse(
        rows,
        transportShown ? inputs.ev.weekdayKm * WEEKDAYS_PER_YEAR * inputs.ev.kWhPerKm : null,
        (row) => cookingEnergy(inputs, row.variant.deviceSet.devices),
      ),
      inputs.costs,
      inputs.battery.capacityKWh,
      inputs.ev.weekdayKm * WEEKDAYS_PER_YEAR,
      cookerReplaced,
    ),
    inputs.embodied,
    inputs.costs,
    deviceSizes(inputs),
    transportShown,
    gridCarbonFactors(
      inputs.gridPathways,
      inputs.gridPathway,
      inputs.startYear,
      inputs.costs.periodYears,
    ),
    cookerReplaced,
  );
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

/** A row in the list on screen, at its rank in the full list. */
export interface ListedRow {
  readonly row: RankedRow;
  readonly rank: number;
  /** Rows between this one and the one above are hidden. */
  readonly afterGap: boolean;
}

/**
 * Sorted rows cut to the best `count`, with the baseline and any setup whose
 * charts are open kept wherever they rank. Each tab ranks the setups its own
 * way, so without this an open setup could drop out of the list, and its
 * charts with it, on changing tab.
 */
export function foldRows(
  sorted: readonly RankedRow[],
  count: number,
  isOpen: (id: string) => boolean,
): ListedRow[] {
  const listed: ListedRow[] = [];
  sorted.forEach((row, index) => {
    if (index >= count && !isBaseline(row) && !isOpen(row.variant.id)) return;
    const above = listed.at(-1)?.rank ?? 0;
    listed.push({ row, rank: index + 1, afterGap: index > above });
  });
  return listed;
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
