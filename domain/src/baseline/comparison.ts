/**
 * Compare a household's system with the fossil-fuel baseline, counting every
 * fuel the home uses: electricity, gas and petrol. A system without a heat
 * pump still heats with gas, and one without an electric vehicle still
 * drives a petrol car, so those stay in its total.
 */
import { type Accounts, account } from "#src/accounting/accounts.ts";
import { SelfConsumptionStrategy } from "#src/control/self-consumption.ts";
import type { Conditions } from "#src/shared/conditions.ts";
import type { BuildingParams } from "#src/simulation/devices/building.ts";
import type { HotWaterParams } from "#src/simulation/devices/hot-water.ts";
import { cookerFor } from "#src/simulation/devices/cooking.ts";
import { simulate } from "#src/simulation/engine.ts";
import type { HouseholdConfig } from "#src/simulation/household.ts";
import {
  type FossilParams,
  type FuelPrices,
  type FuelUse,
  type GasUse,
  gasHeating,
  gasUse,
  monthlyCookingGasKWh,
  petrolDriving,
  priceGas,
  pricePetrol,
} from "./fossil.ts";

/** What the baseline needs beyond the household: the home and driving it serves, and the fuels. */
export interface BaselineConfig {
  /** The home a gas boiler heats when the household has no heat pump; otherwise the heat pump's own are used. */
  readonly building: BuildingParams;
  readonly hotWater: HotWaterParams;
  /** Driven on every weekday, in a petrol car unless the household has an electric vehicle. */
  readonly weekdayKm: number;
  /**
   * False to leave driving out altogether, for a household not considering
   * an EV: neither the baseline nor the system then counts any petrol.
   * True if left out.
   */
  readonly drives?: boolean;
  /**
   * True if a household with a heat pump has its gas supply cut off, so no
   * longer pays the gas standing charge. A home that still cooks with gas
   * keeps its supply whatever this says. False if left out: the supply stays,
   * and its standing charge is still paid.
   */
  readonly disconnectGas?: boolean;
  readonly fossil: FossilParams;
}

/** A year's cost (pence) and carbon (kgCO2e) for each fuel the home uses. */
export interface WholeHomeTotals {
  readonly electricity: FuelUse;
  /** Null when the home has no gas supply. A heat pump home that keeps one pays its standing charge, and for any cooking. */
  readonly gas: GasUse | null;
  /** Null when the home drives electric. */
  readonly petrol: FuelUse | null;
  readonly totalCostPence: number;
  readonly totalCarbonKg: number;
}

export interface BaselineComparison {
  /** Today's typical setup: grid electricity for everyday use, a gas boiler and a petrol car. */
  readonly baseline: WholeHomeTotals;
  /** The household's own system, with gas and petrol for anything it does not electrify. */
  readonly system: WholeHomeTotals;
  /** Baseline cost minus system cost: positive means the system is cheaper. */
  readonly savingPence: number;
  /** Baseline carbon minus system carbon: positive means the system emits less. */
  readonly carbonSavedKg: number;
}

function electricity({ annual, monthly }: Accounts): FuelUse {
  return {
    amount: annual.gridImportKWh,
    monthlyAmount: monthly.map((month) => month.gridImportKWh),
    costPence: annual.netCostPence,
    carbonKg: annual.carbonKg,
    monthlyCarbonKg: monthly.map((month) => month.carbonKg),
    monthlyCostPence: monthly.map((month) => month.netCostPence),
  };
}

/**
 * The gas the system uses, from the baseline's: without the boiler once there
 * is a heat pump, and with whatever its own cooker burns. Null once nothing in
 * the home burns gas and the supply is cut off. A supply kept without burning
 * any still pays its standing charge.
 */
function systemGas(
  household: HouseholdConfig,
  baseline: GasUse,
  config: BaselineConfig,
): GasUse | null {
  const { cooking } = household.applianceLoad;
  const cooker = cookerFor(cooking, household.electricCooking);
  const heatsWithGas = household.heating === null;
  if (heatsWithGas && cooker === cooking.today) return baseline;
  const cooksWithGas = cooking.energy[cooker].gasKWh > 0;
  if (!heatsWithGas && !cooksWithGas && config.disconnectGas) return null;
  return gasUse(
    heatsWithGas ? baseline.heatDeliveredKWh : 0,
    heatsWithGas ? baseline.monthlyBoilerKWh : baseline.monthlyBoilerKWh.map(() => 0),
    monthlyCookingGasKWh(cooking, cooker, baseline.monthlyDays),
    baseline.monthlyDays,
    config.fossil,
  );
}

function wholeHome(electric: FuelUse, gas: GasUse | null, petrol: FuelUse | null): WholeHomeTotals {
  const fuels = [electric, gas, petrol].filter((fuel): fuel is FuelUse => fuel !== null);
  return {
    electricity: electric,
    gas,
    petrol,
    totalCostPence: fuels.reduce((total, fuel) => total + fuel.costPence, 0),
    totalCarbonKg: fuels.reduce((total, fuel) => total + fuel.carbonKg, 0),
  };
}

/**
 * Everything the fossil-fuel baseline depends on besides the year of
 * conditions: the home's grid connection and everyday use, the building and
 * cylinder a boiler heats, the driving, and the fuels. Setups that agree on
 * these, run on the same conditions, have the same baseline, so a caller can
 * work it out once and share it (see fossilBaseline).
 */
export function baselineInputs(household: HouseholdConfig, config: BaselineConfig) {
  // A heat pump household's own building and cylinder, so both heat sources serve the same home.
  const heated = household.heating ?? config;
  return {
    grid: household.grid,
    applianceLoad: household.applianceLoad,
    building: heated.building,
    hotWater: heated.hotWater,
    weekdayKm: config.weekdayKm,
    drives: config.drives !== false,
    fossil: config.fossil,
  };
}

/** Today's typical setup for the same home: grid electricity for everyday use, a gas boiler, today's cooker and a petrol car. */
export interface FossilBaseline extends WholeHomeTotals {
  /** The baseline always heats with gas. */
  readonly gas: GasUse;
}

/**
 * The fossil-fuel baseline for `household`'s home on `conditions`. It does
 * not depend on the household's devices, only on baselineInputs and the
 * conditions, so one result serves every setup of the same home in the same
 * year on the same tariff.
 */
export function fossilBaseline(
  household: HouseholdConfig,
  config: BaselineConfig,
  conditions: Conditions,
): FossilBaseline {
  const inputs = baselineInputs(household, config);
  // The baseline home's electricity: everyday use only, all from the grid.
  const gridOnly: HouseholdConfig = {
    grid: inputs.grid,
    applianceLoad: inputs.applianceLoad,
    solar: null,
    battery: null,
    heating: null,
    ev: null,
  };
  const baselineElectricity = electricity(
    account(simulate(gridOnly, conditions, new SelfConsumptionStrategy()), conditions),
  );
  const gas = gasHeating(
    inputs.applianceLoad,
    inputs.building,
    inputs.hotWater,
    inputs.fossil,
    conditions,
  );
  const petrol = inputs.drives ? petrolDriving(inputs.weekdayKm, inputs.fossil, conditions) : null;
  return { ...wholeHome(baselineElectricity, gas, petrol), gas };
}

/**
 * Compare the system's electricity accounts, from a run of `household`
 * on `conditions`, with the fossil-fuel baseline for the same home. Pass
 * `baseline` when it has already been worked out for these conditions, with
 * fossilBaseline, to save working it out again.
 */
export function compareWithBaseline(
  household: HouseholdConfig,
  systemAccounts: Accounts,
  config: BaselineConfig,
  conditions: Conditions,
  baseline: FossilBaseline = fossilBaseline(household, config, conditions),
): BaselineComparison {
  const { gas, petrol } = baseline;
  const system = wholeHome(
    electricity(systemAccounts),
    systemGas(household, gas, config),
    household.ev === null ? petrol : null,
  );
  return {
    baseline,
    system,
    savingPence: baseline.totalCostPence - system.totalCostPence,
    carbonSavedKg: baseline.totalCarbonKg - system.totalCarbonKg,
  };
}

/**
 * The same totals with gas and petrol priced again at `prices`, from the
 * energy each month burned. Fuel prices do not change what any device does,
 * so a run's results can be priced again without running it again.
 * Electricity is left as it is: its tariff does change what the battery and
 * heat pump do.
 */
export function repriceFuels<T extends WholeHomeTotals>(totals: T, prices: FuelPrices): T {
  const gas =
    totals.gas === null
      ? null
      : { ...totals.gas, ...priceGas(totals.gas.monthlyAmount, totals.gas.monthlyDays, prices) };
  const petrol =
    totals.petrol === null
      ? null
      : { ...totals.petrol, ...pricePetrol(totals.petrol.monthlyAmount, prices) };
  return { ...totals, ...wholeHome(totals.electricity, gas, petrol), gas };
}

/** The same totals with the carbon of the electricity replaced, month by month. */
export function recountElectricity(
  totals: WholeHomeTotals,
  monthlyCarbonKg: readonly number[],
): WholeHomeTotals {
  const electricity = {
    ...totals.electricity,
    monthlyCarbonKg,
    carbonKg: monthlyCarbonKg.reduce((sum, kg) => sum + kg, 0),
  };
  return wholeHome(electricity, totals.gas, totals.petrol);
}

/** A comparison with both sides' gas and petrol priced again at `prices`: see repriceFuels. */
export function repriceComparison(
  comparison: BaselineComparison,
  prices: FuelPrices,
): BaselineComparison {
  const baseline = repriceFuels(comparison.baseline, prices);
  const system = repriceFuels(comparison.system, prices);
  return {
    baseline,
    system,
    savingPence: baseline.totalCostPence - system.totalCostPence,
    carbonSavedKg: baseline.totalCarbonKg - system.totalCarbonKg,
  };
}
