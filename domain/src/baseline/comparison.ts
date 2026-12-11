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
import { simulate } from "#src/simulation/engine.ts";
import type { HouseholdConfig } from "#src/simulation/household.ts";
import {
  type FossilParams,
  type FuelUse,
  type GasHeating,
  gasHeating,
  petrolDriving,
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
  readonly fossil: FossilParams;
}

/** A year's cost (pence) and carbon (kgCO2e) for each fuel the home uses. */
export interface WholeHomeTotals {
  readonly electricity: FuelUse;
  /** Null when the home has no gas supply. */
  readonly gas: GasHeating | null;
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
    costPence: annual.netCostPence,
    carbonKg: annual.carbonKg,
    monthlyCarbonKg: monthly.map((month) => month.carbonKg),
    monthlyCostPence: monthly.map((month) => month.netCostPence),
  };
}

function wholeHome(
  electric: FuelUse,
  gas: GasHeating | null,
  petrol: FuelUse | null,
): WholeHomeTotals {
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
 * Compare the system's electricity accounts, from a run of `household`
 * on `conditions`, with the fossil-fuel baseline for the same home.
 */
export function compareWithBaseline(
  household: HouseholdConfig,
  systemAccounts: Accounts,
  config: BaselineConfig,
  conditions: Conditions,
): BaselineComparison {
  // The baseline home's electricity: everyday use only, all from the grid.
  const gridOnly: HouseholdConfig = {
    grid: household.grid,
    applianceLoad: household.applianceLoad,
    solar: null,
    battery: null,
    heating: null,
    ev: null,
  };
  const baselineElectricity = electricity(
    account(simulate(gridOnly, conditions, new SelfConsumptionStrategy()), conditions),
  );
  // A heat pump household's own building and cylinder, so both heat sources serve the same home.
  const heated = household.heating ?? config;
  const gas = gasHeating(
    household.applianceLoad,
    heated.building,
    heated.hotWater,
    config.fossil,
    conditions,
  );
  const petrol =
    config.drives === false ? null : petrolDriving(config.weekdayKm, config.fossil, conditions);

  const baseline = wholeHome(baselineElectricity, gas, petrol);
  const system = wholeHome(
    electricity(systemAccounts),
    household.heating === null ? gas : null,
    household.ev === null ? petrol : null,
  );
  return {
    baseline,
    system,
    savingPence: baseline.totalCostPence - system.totalCostPence,
    carbonSavedKg: baseline.totalCarbonKg - system.totalCarbonKg,
  };
}
