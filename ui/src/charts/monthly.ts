/**
 * Shape a run's monthly totals into the rows each chart draws: one row per
 * month, money in pounds, energy in kWh, carbon in kgCO2e.
 */
import { type Accounts, type WholeHomeTotals, consumptionKWh, selfSuppliedKWh } from "@rtn/domain";
import { MONTH_NAMES, penceToPounds } from "#src/format.ts";

export interface CostRow {
  readonly month: string;
  readonly importCost: number;
  readonly standingCharge: number;
  /** Negative: credit is drawn below zero. */
  readonly exportCredit: number;
  /** Gas and petrol, where the home still burns them; zero otherwise. */
  readonly gas: number;
  readonly petrol: number;
  /** Everything above, less export credit: the whole home's net cost. */
  readonly netCost: number;
}

export interface EnergyRow {
  readonly month: string;
  readonly applianceLoad: number;
  readonly heating: number;
  readonly hotWater: number;
  readonly ev: number;
  /** Solar used in the home or stored in the battery. */
  readonly solarSelfUsed: number;
  readonly solarExported: number;
  /** The share of the month's use not met by grid imports, 0 to 1; null if nothing was used. */
  readonly selfSufficiency: number | null;
}

/** A month's carbon, kgCO2e, split between the home and driving. */
export interface CarbonRow {
  readonly month: string;
  /** Everything but driving: grid electricity, and gas where the home still burns it. */
  readonly home: number;
  /** Driving: petrol, or the EV's share of the grid electricity. */
  readonly transport: number;
}

/**
 * Each month's bills. Without whole-home totals, as when a run had no
 * baseline comparison, only the electricity bill is known.
 */
export function costByMonth(accounts: Accounts, home?: WholeHomeTotals): CostRow[] {
  return accounts.monthly.map((totals, monthIndex) => {
    const gasPence = home?.gas?.monthlyCostPence[monthIndex] ?? 0;
    // Gas's standing charge goes with the electricity's, leaving Gas as the gas burned.
    const gasStandingPence = home?.gas?.monthlyStandingChargePence[monthIndex] ?? 0;
    const petrolPence = home?.petrol?.monthlyCostPence[monthIndex] ?? 0;
    return {
      month: MONTH_NAMES[monthIndex]!,
      importCost: penceToPounds(totals.importCostPence),
      standingCharge: penceToPounds(totals.standingChargePence + gasStandingPence),
      exportCredit: -penceToPounds(totals.exportCreditPence),
      gas: penceToPounds(gasPence - gasStandingPence),
      petrol: penceToPounds(petrolPence),
      netCost: penceToPounds(totals.netCostPence + gasPence + petrolPence),
    };
  });
}

export function energyByMonth(accounts: Accounts): EnergyRow[] {
  return accounts.monthly.map((totals, monthIndex) => {
    const used = consumptionKWh(totals);
    return {
      month: MONTH_NAMES[monthIndex]!,
      applianceLoad: totals.applianceLoadKWh,
      heating: totals.heatingKWh,
      hotWater: totals.hotWaterKWh + totals.legionellaKWh,
      ev: totals.evKWh,
      // From imports, so solar stored in a DC battery counts too.
      solarSelfUsed: selfSuppliedKWh(totals),
      solarExported: totals.gridExportKWh,
      // Measured as in the ranking, so the months sit beside the year's score.
      selfSufficiency: used > 0 ? selfSuppliedKWh(totals) / used : null,
    };
  });
}

/**
 * Carbon for each month, for the home and for driving. The EV carries the
 * share of the month's grid carbon that it takes of the month's electricity.
 * Shared month by month, so a heat pump's winter imports are not put down to
 * driving; the ranking shares the year as a whole, so its transport figure
 * can differ a little from these added up. Without whole-home totals, as when
 * a run had no baseline comparison, only grid electricity is known.
 */
export function carbonByMonth(accounts: Accounts, home?: WholeHomeTotals): CarbonRow[] {
  return accounts.monthly.map((totals, monthIndex) => {
    const used = consumptionKWh(totals);
    const evCarbon = used > 0 ? (totals.evKWh / used) * totals.carbonKg : 0;
    return {
      month: MONTH_NAMES[monthIndex]!,
      home: totals.carbonKg - evCarbon + (home?.gas?.monthlyCarbonKg[monthIndex] ?? 0),
      transport: evCarbon + (home?.petrol?.monthlyCarbonKg[monthIndex] ?? 0),
    };
  });
}
