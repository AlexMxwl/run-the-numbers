/**
 * Shape a run's monthly totals into the rows each chart draws: one row per
 * month, money in pounds, energy in kWh, carbon in kgCO2e.
 */
import {
  type Accounts,
  type PriceBand,
  type WholeHomeTotals,
  consumptionKWh,
  selfSuppliedKWh,
  solarSuppliedKWh,
} from "@rtn/domain";
import { MONTH_NAMES, penceToPounds } from "#src/format.ts";

/** The field for one of a tariff's import or export price bands, counted from its lowest. */
export type BandKey = `import${number}` | `export${number}`;

export interface CostRow {
  readonly month: string;
  readonly importCost: number;
  /** The parts of importCost and exportCredit in each of the tariff's price bands, if it has them. */
  readonly [band: BandKey]: number;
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
  /** Solar used in the home or stored in the battery, with what the battery then loses. */
  readonly solarUsed: number;
  readonly gridImport: number;
  /** Negative: exports are drawn below zero. */
  readonly solarExported: number;
  /** Negative too. What the battery sold, whether it was filled by solar or the grid. */
  readonly batteryExported: number;
  /** The share of the month's use not met by grid imports, 0 to 1; null if nothing was used. */
  readonly selfSufficiency: number | null;
}

/** A month's carbon, kgCO2e, split by where the energy came from and what it was used for. */
export interface CarbonRow {
  readonly month: string;
  /** Grid electricity for everything but heating and the EV, with what fills the battery. */
  readonly electricityAppliances: number;
  /** Grid electricity for the heat pump and immersion heater. */
  readonly electricityHeating: number;
  /** Grid electricity for the EV. */
  readonly electricityTransport: number;
  /** Gas burned by the boiler, for space heating and hot water. */
  readonly gasHeating: number;
  readonly gasCooking: number;
  readonly petrolTransport: number;
}

/** A month's bill in each price band, in pounds: exports below zero, as credit is. */
function bandFields(
  side: "import" | "export",
  bands: readonly PriceBand[],
  monthIndex: number,
): Record<BandKey, number> {
  const sign = side === "import" ? 1 : -1;
  return Object.fromEntries(
    bands.map((band, index) => [
      `${side}${index}` satisfies BandKey,
      sign * penceToPounds(band.monthlyPence[monthIndex]!),
    ]),
  );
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
      ...bandFields("import", accounts.importBands, monthIndex),
      ...bandFields("export", accounts.exportBands, monthIndex),
      standingCharge: penceToPounds(totals.standingChargePence + gasStandingPence),
      exportCredit: -penceToPounds(totals.exportCreditPence),
      gas: penceToPounds(gasPence - gasStandingPence),
      petrol: penceToPounds(petrolPence),
      netCost: penceToPounds(totals.netCostPence + gasPence + petrolPence),
    };
  });
}

/**
 * Each month's electricity: what it was used for, and where it came from.
 * Solar used at home and imports come to more than the use, by the battery's
 * losses, what it sold, and any more it holds at the month's end than its start.
 */
export function energyByMonth(accounts: Accounts): EnergyRow[] {
  return accounts.monthly.map((totals, monthIndex) => {
    const used = consumptionKWh(totals);
    const solarExported = totals.gridExportKWh - totals.batteryExportKWh;
    return {
      month: MONTH_NAMES[monthIndex]!,
      applianceLoad: totals.applianceLoadKWh,
      heating: totals.heatingKWh,
      hotWater: totals.hotWaterKWh + totals.legionellaKWh,
      ev: totals.evKWh,
      solarUsed: solarSuppliedKWh(totals) - solarExported,
      gridImport: totals.gridImportKWh,
      solarExported: -solarExported,
      batteryExported: -totals.batteryExportKWh,
      // Measured as in the ranking, so the months sit beside the year's score.
      selfSufficiency: used > 0 ? selfSuppliedKWh(totals) / used : null,
    };
  });
}

/**
 * The year's electricity as one row, on the same terms as the months: their
 * sum, with the year's own self-sufficiency.
 */
export function energyByYear(accounts: Accounts): EnergyRow {
  const months = energyByMonth(accounts);
  const sum = (key: keyof Omit<EnergyRow, "month" | "selfSufficiency">) =>
    months.reduce((total, month) => total + month[key], 0);
  const used = consumptionKWh(accounts.annual);
  return {
    month: "Year",
    applianceLoad: sum("applianceLoad"),
    heating: sum("heating"),
    hotWater: sum("hotWater"),
    ev: sum("ev"),
    solarUsed: sum("solarUsed"),
    gridImport: sum("gridImport"),
    solarExported: sum("solarExported"),
    batteryExported: sum("batteryExported"),
    selfSufficiency: used > 0 ? selfSuppliedKWh(accounts.annual) / used : null,
  };
}

/**
 * Carbon for each month, by energy source and use. Electricity for heating and
 * the EV counts at the grid's carbon when it was imported, as in the ranking,
 * so the months add up to the figures there: its heating is electricity's and
 * gas's here with cooking's gas, and its transport electricity's and petrol's.
 * Without whole-home totals, as when a run had no baseline comparison, only
 * grid electricity is known.
 */
export function carbonByMonth(accounts: Accounts, home?: WholeHomeTotals): CarbonRow[] {
  return accounts.monthly.map((totals, monthIndex) => {
    const gasKg = home?.gas?.monthlyCarbonKg[monthIndex] ?? 0;
    const gasKWh = home?.gas?.monthlyAmount[monthIndex] ?? 0;
    const boilerKWh = home?.gas?.monthlyBoilerKWh[monthIndex] ?? 0;
    const cookingShare = gasKWh > 0 ? (gasKWh - boilerKWh) / gasKWh : 0;
    return {
      month: MONTH_NAMES[monthIndex]!,
      electricityAppliances: totals.carbonKg - totals.heatImportCarbonKg - totals.evImportCarbonKg,
      electricityHeating: totals.heatImportCarbonKg,
      electricityTransport: totals.evImportCarbonKg,
      gasHeating: gasKg * (1 - cookingShare),
      gasCooking: gasKg * cookingShare,
      petrolTransport: home?.petrol?.monthlyCarbonKg[monthIndex] ?? 0,
    };
  });
}
