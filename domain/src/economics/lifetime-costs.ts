/**
 * What a setup costs to buy and keep running over a period of years, and
 * how long its savings take to pay that back. The simulation runs one year;
 * this module repeats that year's saving over the period, against the cost
 * of buying the devices, replacing any that wear out, and the boiler the
 * home no longer needs to buy.
 *
 * Money is in pounds here, as prices are quoted, apart from the yearly
 * saving that comes in from the accounts in pence.
 *
 * Everything is in today's money (real terms). Each month's money is
 * discounted back to today at the discount rate, so a pound saved in year 20
 * counts for less than one spent on day one; at a discount rate of 0 every
 * pound counts the same. The energy price rise is the rise above inflation.
 *
 * Simplifications, on purpose for a first version:
 * - Every year saves the same as the simulated year, raised by the energy
 *   price rise. Panels and batteries do not degrade.
 * - A device that wears out within the period is bought again at today's
 *   price (without the grant). Whatever life is left in any device at the
 *   end of the period is credited back, in proportion to its price.
 * - An EV is counted by what it adds over the equivalent petrol car the
 *   household would otherwise buy when it next replaces its car: its price
 *   premium, which can shrink as new EVs get cheaper, and the extra value it
 *   loses by the time it is sold. The cars themselves, their finance and
 *   their other running costs are outside the comparison; specialised car
 *   cost calculators cover those.
 */
import { type Cooker, gasParts } from "#src/simulation/devices/cooking.ts";
import type { DeviceSelection } from "#src/simulation/household.ts";

/** The VAT added to a price entered before VAT. */
export type VatRate = 0 | 0.05 | 0.2;

export const VAT_RATES: readonly VatRate[] = [0, 0.05, 0.2];

export interface SolarCosts {
  /** Panels, inverter, scaffolding and fitting, before VAT. */
  readonly pricePounds: number;
  readonly vatRate: VatRate;
  /** Years the panels last. */
  readonly lifetimeYears: number;
  /** A replacement inverter, fitted, before VAT. */
  readonly inverterReplacementPounds: number;
  /** Years an inverter lasts, so how often it is replaced. */
  readonly inverterLifetimeYears: number;
}

export interface BatteryCosts {
  /**
   * The part of the fitted price that is the same for any size, before VAT:
   * labour, the inverter, surveys and paperwork. AC-coupled with its own
   * inverter, or DC-coupled.
   */
  readonly fixedPounds: number;
  /** The rest of the fitted price, for each kWh of capacity, before VAT. */
  readonly perKWhPounds: number;
  /**
   * Taken off the first battery when solar panels are fitted with it, before
   * VAT: one visit, one set of paperwork. A replacement is a job of its own.
   */
  readonly withSolarSavingPounds: number;
  readonly vatRate: VatRate;
  readonly lifetimeYears: number;
}

export interface HeatPumpCosts {
  /** The heat pump, cylinder and any radiator changes, fitted, before VAT. */
  readonly pricePounds: number;
  /**
   * A new heat pump when the first wears out, fitted, before VAT. Less than
   * the first: the pipework, radiators, cylinder and design are already done.
   */
  readonly replacementPounds: number;
  readonly vatRate: VatRate;
  readonly lifetimeYears: number;
  /** Take a UK Government grant off the first installation. */
  readonly grantApplied: boolean;
  readonly grantPounds: number;
}

export interface CookingCosts {
  /**
   * An electric hob, VAT included. Paid once, like the oven: later ones are
   * taken to cost what replacing today's cooker would have.
   */
  readonly hobPounds: number;
  /** An electric oven, fitted, VAT included. Only a home with a gas oven pays for it. */
  readonly ovenPounds: number;
  /** The work of moving off gas: a cooker circuit, fitting the hob and capping the gas, VAT included. */
  readonly workPounds: number;
}

export interface ChargerCosts {
  /** The home charger, fitted, VAT included. */
  readonly pricePounds: number;
  readonly lifetimeYears: number;
}

/**
 * What a battery costs fitted, before VAT, on its own or in the same job as
 * solar panels. The saving never takes the price below zero.
 */
export function batteryPricePounds(
  costs: BatteryCosts,
  capacityKWh: number,
  withSolar = false,
): number {
  const alone = costs.fixedPounds + costs.perKWhPounds * capacityKWh;
  return withSolar ? Math.max(0, alone - costs.withSolarSavingPounds) : alone;
}

/** Whether the household buys its cars new or used. */
export type CarBought = "new" | "used";

export const CAR_BOUGHT: readonly CarBought[] = ["new", "used"];

/**
 * What choosing an EV adds over the equivalent petrol car, bought when the
 * household next replaces its car and again each time it does, new or used at
 * the same age. Worked out from both cars' list prices and how fast each
 * loses value: see evPremium. The Electric Car Grant is a discount the dealer
 * takes off a new EV's price, so it comes off the first EV's premium on day one.
 */
export interface ElectricVehicleCosts {
  /** The EV's list price new, VAT included. */
  readonly pricePounds: number;
  /** The equivalent petrol car's list price new, VAT included. */
  readonly petrolPricePounds: number;
  /** The share of its value the EV loses each year, on what is left (declining balance): 0.2 for 20%. */
  readonly depreciationRate: number;
  /** The same for the petrol car. */
  readonly petrolDepreciationRate: number;
  /** New EVs get closer in price to petrol cars as the years go by. Off, the gap stays as it is on day one. */
  readonly premiumFalls: boolean;
  /**
   * Years from day one until a new EV costs the same as the petrol car. The
   * gap narrows in a straight line until then, and stays closed after.
   */
  readonly priceParityAfterYears: number;
  readonly bought: CarBought;
  /** Used: how old each car is when bought. */
  readonly ageWhenBoughtYears: number;
  /** Years the household keeps a car before replacing it. */
  readonly lifetimeYears: number;
  /** Take a UK Government grant off the first EV, bought new. */
  readonly grantApplied: boolean;
  readonly grantPounds: number;
  /**
   * Electric Vehicle Excise Duty, per mile driven, in today's money: the EV's
   * counterpart to the fuel duty already in the petrol price. 0 to leave out.
   */
  readonly mileageChargePencePerMile: number;
  /** Years from day one until the mileage charge starts. */
  readonly mileageChargeFromYears: number;
}

/** What choosing an EV adds over the equivalent petrol car, before any grant. */
export interface EvPremium {
  /**
   * How much more the EV costs to buy, at the age it is bought: never below 0,
   * as a used EV is taken to cost no less than the petrol car.
   */
  readonly premiumPounds: number;
  /**
   * The premium's value lost by the time the EV is sold, after the years it
   * is kept: it pays the premium and gets back what is left of it then, so
   * below 0 when the EV is still worth more than the petrol car.
   */
  readonly extraValueLostPounds: number;
}

/** A car's value after a number of years, losing a fixed share of what is left each year. */
const valueAfter = (pricePounds: number, rate: number, years: number) =>
  pricePounds * (1 - rate) ** years;

/** The share of day one's gap between the two new prices that is left after a number of years. */
function newPremiumLeft(ev: ElectricVehicleCosts, years: number): number {
  if (!ev.premiumFalls || years <= 0) return 1;
  return Math.max(0, 1 - years / ev.priceParityAfterYears);
}

/**
 * The EV's premium over the petrol car, from their prices, depreciation and
 * ages, for a car bought a number of years from day one. The EV's faster
 * depreciation wears its premium down until the two cars are worth the same,
 * and no further: an EV is never taken to be worth less than the equivalent
 * petrol car.
 *
 * When new EVs get cheaper, so do used ones: a used EV is worth its share of
 * what a new one costs at the time. An EV bought before prices fell therefore
 * loses more of its premium by the time it is sold.
 */
export function evPremium(ev: ElectricVehicleCosts, boughtAfterYears = 0): EvPremium {
  const age = ev.bought === "used" ? ev.ageWhenBoughtYears : 0;
  const sold = age + ev.lifetimeYears;
  /** How much more an EV of an age is worth than the petrol car, some years from day one. */
  const premiumAt = (carAge: number, years: number) => {
    const newPricePounds =
      ev.petrolPricePounds + (ev.pricePounds - ev.petrolPricePounds) * newPremiumLeft(ev, years);
    return Math.max(
      0,
      valueAfter(newPricePounds, ev.depreciationRate, carAge) -
        valueAfter(ev.petrolPricePounds, ev.petrolDepreciationRate, carAge),
    );
  };
  return {
    premiumPounds: premiumAt(age, boughtAfterYears),
    extraValueLostPounds: -premiumAt(sold, boughtAfterYears + ev.lifetimeYears),
  };
}

/**
 * What today's home would otherwise spend: its gas boiler wears out. A setup
 * with a heat pump no longer buys boilers, so those are credited.
 */
export interface AvoidedCosts {
  /** A new gas boiler, fitted, VAT included. */
  readonly boilerPounds: number;
  readonly boilerLifetimeYears: number;
  /**
   * How old today's boiler is, in years. The first new boiler would have
   * been bought when it wore out, so that is when it is credited.
   */
  readonly boilerAgeYears: number;
}

export interface LifetimeCostParams {
  readonly solar: SolarCosts;
  readonly battery: BatteryCosts;
  readonly heatPump: HeatPumpCosts;
  readonly cooking: CookingCosts;
  readonly charger: ChargerCosts;
  readonly ev: ElectricVehicleCosts;
  readonly avoided: AvoidedCosts;
  /**
   * Count the EV's premium over the equivalent petrol car, its grant and its
   * extra value lost. Off, an EV setup counts only its charger and the energy
   * it saves, petrol and any mileage charge included.
   */
  readonly includeEvPremium: boolean;
  /** The years the setups are compared over. */
  readonly periodYears: number;
  /** Energy prices, and so the yearly saving, rise by this share each year above inflation: 0.02 for 2%. */
  readonly energyPriceRise: number;
  /** Money a year from now is worth this much less than money today, in real terms: 0.03 for 3%. */
  readonly discountRate: number;
}

/** The lines a setup's costs and savings over the period are broken into. */
export type CostLine =
  | "solar"
  | "inverter"
  | "battery"
  | "heatPump"
  | "grant"
  | "cooking"
  | "charger"
  | "ev"
  | "evGrant"
  | "evValueLost"
  | "mileageCharge"
  | "boiler"
  | "leftOver"
  | "energy";

/** A setup's money over the period. Positive is spent, negative is saved or credited. */
export type CostBreakdown = Readonly<Record<CostLine, number>>;

export interface LifetimeCosts {
  /** Paid on day one for the devices: prices with VAT, less the grants; an EV counts its premium. */
  readonly upfrontPounds: number;
  /** The same, less any boiler the home no longer buys on day one. */
  readonly netUpfrontPounds: number;
  /**
   * Years until the discounted savings and credits have paid back everything spent,
   * replacements included, for good, to the month. 0 when nothing is owed; null when
   * the period ends first, so whenever the net saving is below zero.
   */
  readonly paybackYears: number | null;
  /**
   * Everything saved less everything spent over the period, replacements and
   * left-over life included, each discounted to today: the net present value.
   */
  readonly netSavingPounds: number;
  readonly breakdown: CostBreakdown;
  /**
   * The breakdown and the yearly figures below are discounted to today too.
   * The same, for day one and then each year of the period: periodYears + 1
   * entries. They add up to the breakdown.
   */
  readonly yearlyBreakdown: readonly CostBreakdown[];
  /** The running total of savings less spending at the end of each year, year 0 first: periodYears + 1 entries. */
  readonly yearlyPositionPounds: readonly number[];
}

export const MONTHS_PER_YEAR = 12;

/** One purchase: money out at given months, and how long what was bought lasts. */
interface Purchase {
  readonly line: CostLine;
  readonly month: number;
  /** Positive is spent, negative is a credit (an avoided purchase). Months from the purchase. */
  readonly payments: readonly { readonly afterMonths: number; readonly pounds: number }[];
  readonly lifetimeMonths: number;
  /** Whether this is the first of its kind, for the upfront cost and the grants. */
  readonly first: boolean;
  /** For an EV: the extra value it loses, paid when it is replaced or in proportion at the end. */
  readonly valueLostPounds?: number;
}

const withVat = (pounds: number, vatRate: VatRate) => pounds * (1 + vatRate);

/**
 * The same thing bought on day one, or at a later start, and again each
 * time it wears out within the period.
 */
function repeated(
  line: CostLine,
  lifetimeYears: number,
  periodMonths: number,
  payments: Purchase["payments"],
  firstPayments: Purchase["payments"] = payments,
  startMonth = 0,
): Purchase[] {
  const lifetimeMonths = Math.max(1, Math.round(lifetimeYears * MONTHS_PER_YEAR));
  const purchases: Purchase[] = [];
  for (let month = startMonth; month < periodMonths; month += lifetimeMonths) {
    const first = purchases.length === 0;
    purchases.push({
      line,
      month,
      payments: first ? firstPayments : payments,
      lifetimeMonths,
      first,
    });
  }
  return purchases;
}

/** An inverter bought each time the last one wears out, but not on day one: it comes with the panels. */
function inverterReplacements(solar: SolarCosts, periodMonths: number): Purchase[] {
  const panelsMonths = Math.round(solar.lifetimeYears * MONTHS_PER_YEAR);
  if (solar.inverterLifetimeYears <= 0) return [];
  return repeated("inverter", solar.inverterLifetimeYears, periodMonths, [
    { afterMonths: 0, pounds: withVat(solar.inverterReplacementPounds, solar.vatRate) },
  ]).filter(
    // Day one's inverter is in the solar price, and new panels come with a new inverter.
    (purchase) => purchase.month > 0 && purchase.month % panelsMonths !== 0,
  );
}

/** Months until a device this old wears out, or is replaced: none if it is already due. */
export function monthsLeft(lifetimeYears: number, ageYears: number): number {
  return Math.max(0, Math.round((lifetimeYears - ageYears) * MONTHS_PER_YEAR));
}

/** Everything the devices in a set cost, and the purchases they make unnecessary, over the period. */
function purchasesFor(
  params: LifetimeCostParams,
  devices: DeviceSelection,
  batteryKWh: number,
  periodMonths: number,
): Purchase[] {
  const { solar, battery, heatPump, charger, ev, avoided } = params;
  const once = (pounds: number) => [{ afterMonths: 0, pounds }];
  const purchases: Purchase[] = [];
  if (devices.solar) {
    purchases.push(
      ...repeated(
        "solar",
        solar.lifetimeYears,
        periodMonths,
        once(withVat(solar.pricePounds, solar.vatRate)),
      ),
      ...inverterReplacements(solar, periodMonths),
    );
  }
  if (devices.battery) {
    purchases.push(
      ...repeated(
        "battery",
        battery.lifetimeYears,
        periodMonths,
        once(withVat(batteryPricePounds(battery, batteryKWh), battery.vatRate)),
        once(withVat(batteryPricePounds(battery, batteryKWh, devices.solar), battery.vatRate)),
      ),
    );
  }
  if (devices.heatPump) {
    purchases.push(
      ...repeated(
        "heatPump",
        heatPump.lifetimeYears,
        periodMonths,
        once(withVat(heatPump.replacementPounds, heatPump.vatRate)),
        once(withVat(heatPump.pricePounds, heatPump.vatRate)),
      ),
      // Credited when today's boiler would have worn out, then each time its successor would.
      ...repeated(
        "boiler",
        avoided.boilerLifetimeYears,
        periodMonths,
        once(-avoided.boilerPounds),
        once(-avoided.boilerPounds),
        monthsLeft(avoided.boilerLifetimeYears, avoided.boilerAgeYears),
      ),
    );
  }
  if (devices.ev) {
    purchases.push(
      ...repeated("charger", charger.lifetimeYears, periodMonths, once(charger.pricePounds)),
    );
  }
  if (devices.ev && params.includeEvPremium) {
    purchases.push(
      ...repeated("ev", ev.lifetimeYears, periodMonths, once(0)).map((purchase) => {
        const { premiumPounds, extraValueLostPounds } = evPremium(
          ev,
          purchase.month / MONTHS_PER_YEAR,
        );
        return {
          ...purchase,
          payments: once(premiumPounds),
          valueLostPounds: extraValueLostPounds,
        };
      }),
    );
  }
  return purchases;
}

function emptyBreakdown(): Record<CostLine, number> {
  return {
    solar: 0,
    inverter: 0,
    battery: 0,
    heatPump: 0,
    grant: 0,
    cooking: 0,
    charger: 0,
    ev: 0,
    evGrant: 0,
    evValueLost: 0,
    mileageCharge: 0,
    boiler: 0,
    leftOver: 0,
    energy: 0,
  };
}

const KM_PER_MILE = 1.609344;

/** What it costs to replace the parts of a cooker that burn gas with electric ones, work included. */
function cookingSwitchPounds(costs: CookingCosts, today: Cooker): number {
  const { hob, oven } = gasParts(today);
  return (hob ? costs.hobPounds + costs.workPounds : 0) + (oven ? costs.ovenPounds : 0);
}

/**
 * A setup's costs and savings over the period, given the devices it has, the
 * yearly saving its simulated year made against the baseline, and how far the
 * household drives in a year (for the EV's mileage charge).
 *
 * @param batteryKWh The battery's capacity, which its price depends on. Any
 *   number will do for a setup without one.
 * @param cookerReplaced Today's cooker, if the setup also switches from it to
 *   electric cooking, and so pays for that on day one. Null if it does not.
 */
export function lifetimeCosts(
  params: LifetimeCostParams,
  devices: DeviceSelection,
  batteryKWh: number,
  yearlySavingPence: number,
  drivingKmPerYear = 0,
  cookerReplaced: Cooker | null = null,
): LifetimeCosts {
  const periodYears = Math.max(1, Math.round(params.periodYears));
  const periodMonths = periodYears * MONTHS_PER_YEAR;
  const purchases = purchasesFor(params, devices, batteryKWh, periodMonths);
  const grant = devices.heatPump && params.heatPump.grantApplied ? -params.heatPump.grantPounds : 0;

  // Money out (+) or in (−) at the end of each month, month 0 being day one.
  const all: number[] = Array.from({ length: periodMonths + 1 }, () => 0);
  // What a pound at the end of a month is worth today.
  const discount = (month: number) => (1 + params.discountRate) ** (-month / MONTHS_PER_YEAR);
  const add = (flows: number[], month: number, pounds: number) => {
    flows[month] = flows[month]! + pounds * discount(month);
  };
  const breakdown = emptyBreakdown();
  // Day one, then each year: the money that went out or came in during it.
  const yearly = Array.from({ length: periodYears + 1 }, emptyBreakdown);
  /** Money out (+) or in (−) at the end of a month, on one line of the breakdown. */
  const record = (month: number, line: CostLine, pounds: number) => {
    add(all, month, pounds);
    breakdown[line] += pounds * discount(month);
    yearly[Math.ceil(month / MONTHS_PER_YEAR)]![line] += pounds * discount(month);
  };
  record(0, "grant", grant);
  const cookingPounds = cookerReplaced ? cookingSwitchPounds(params.cooking, cookerReplaced) : 0;
  record(0, "cooking", cookingPounds);
  const evGrant =
    devices.ev && params.includeEvPremium && params.ev.bought === "new" && params.ev.grantApplied
      ? -params.ev.grantPounds
      : 0;
  record(0, "evGrant", evGrant);

  for (const purchase of purchases) {
    let total = 0;
    for (const { afterMonths, pounds } of purchase.payments) {
      total += pounds;
      // Payments beyond the period are still owed: they land on its last month.
      const month = Math.min(periodMonths, purchase.month + afterMonths);
      record(month, purchase.line, pounds);
    }
    if (purchase.valueLostPounds !== undefined) {
      // The extra value an EV loses, paid when it is replaced, or the share lost so far at the
      // end of the period.
      const heldMonths = Math.min(periodMonths - purchase.month, purchase.lifetimeMonths);
      record(
        purchase.month + heldMonths,
        "evValueLost",
        (purchase.valueLostPounds * heldMonths) / purchase.lifetimeMonths,
      );
    }
    // Life left at the end of the period is worth its share of what was paid.
    const leftMonths = purchase.month + purchase.lifetimeMonths - periodMonths;
    if (leftMonths > 0) {
      record(periodMonths, "leftOver", -(total * leftMonths) / purchase.lifetimeMonths);
    }
  }

  if (devices.ev) {
    // The mileage charge, month by month once it starts.
    const { ev } = params;
    const fromMonth = Math.round(ev.mileageChargeFromYears * MONTHS_PER_YEAR);
    const pounds =
      ((drivingKmPerYear / KM_PER_MILE) * (ev.mileageChargePencePerMile / 100)) / MONTHS_PER_YEAR;
    for (let month = Math.max(1, fromMonth + 1); month <= periodMonths; month++) {
      record(month, "mileageCharge", pounds);
    }
  }

  // The saving comes in month by month, rising with energy prices each year.
  const yearlySavingPounds = yearlySavingPence / 100;
  for (let month = 1; month <= periodMonths; month++) {
    const year = Math.floor((month - 1) / MONTHS_PER_YEAR);
    const saved = (yearlySavingPounds * (1 + params.energyPriceRise) ** year) / MONTHS_PER_YEAR;
    record(month, "energy", -saved);
  }

  let running = 0;
  const allPosition = all.map((flow) => (running -= flow));
  const upfrontPounds =
    purchases
      .filter((purchase) => purchase.first && purchase.line !== "boiler")
      .reduce(
        (sum, purchase) =>
          sum +
          purchase.payments
            .filter((payment) => payment.afterMonths === 0)
            .reduce((paid, payment) => paid + payment.pounds, 0),
        0,
      ) +
    grant +
    evGrant +
    cookingPounds;

  return {
    upfrontPounds,
    netUpfrontPounds: -allPosition[0]!,
    paybackYears: paybackYears(allPosition),
    netSavingPounds: allPosition[periodMonths]!,
    breakdown,
    yearlyBreakdown: yearly,
    yearlyPositionPounds: allPosition.filter((_, month) => month % MONTHS_PER_YEAR === 0),
  };
}

/**
 * When the running total last climbs back to zero, in years, to the month.
 * Last rather than first, so a setup that falls behind again, when a device
 * is replaced, is not paid back until it is ahead for good.
 */
export function paybackYears(position: readonly number[]): number | null {
  const end = position.length - 1;
  if (position[end]! < 0) return null;
  for (let month = end; month > 0; month--) {
    const before = position[month - 1]!;
    const after = position[month]!;
    if (before < 0) {
      // Within the month, as the saving comes in evenly.
      const share = after === before ? 1 : -before / (after - before);
      return (month - 1 + share) / MONTHS_PER_YEAR;
    }
  }
  return 0;
}
