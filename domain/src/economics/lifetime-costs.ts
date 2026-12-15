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
 *   price rise, until the gas standing charge is scrapped: from then on, the
 *   year saves what it would have with the charge moved onto the unit rate.
 *   Panels and batteries do not degrade.
 * - A device that wears out within the period is bought again at today's
 *   price (without the grant). Whatever life is left in any device at the
 *   end of the period is credited back, in proportion to its price.
 * - An EV is counted by what it adds over the equivalent petrol car the
 *   household would otherwise buy when it next replaces its car: its price
 *   premium, and the extra value it loses by the time it is sold. The cars
 *   themselves, their finance and their other running costs are outside the
 *   comparison; specialised car cost calculators cover those.
 */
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
  /** The battery fitted, before VAT. AC-coupled with its own inverter, or DC-coupled. */
  readonly pricePounds: number;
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
  /** Take a government grant off the first installation. */
  readonly grantApplied: boolean;
  readonly grantPounds: number;
}

export interface ChargerCosts {
  /** The home charger, fitted, VAT included. */
  readonly pricePounds: number;
  readonly lifetimeYears: number;
}

/** Whether the household buys its cars new or used. */
export type CarBought = "new" | "used";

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
  readonly bought: CarBought;
  /** Used: how old each car is when bought. */
  readonly ageWhenBoughtYears: number;
  /** Years the household keeps a car before replacing it. */
  readonly lifetimeYears: number;
  /** Take a government grant off the first EV, bought new. */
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

/**
 * The EV's premium over the petrol car, from their prices, depreciation and
 * ages. The EV's faster depreciation wears its premium down until the two
 * cars are worth the same, and no further: an EV is never taken to be worth
 * less than the equivalent petrol car.
 */
export function evPremium(ev: ElectricVehicleCosts): EvPremium {
  const age = ev.bought === "used" ? ev.ageWhenBoughtYears : 0;
  const sold = age + ev.lifetimeYears;
  const premiumAt = (years: number) =>
    Math.max(
      0,
      valueAfter(ev.pricePounds, ev.depreciationRate, years) -
        valueAfter(ev.petrolPricePounds, ev.petrolDepreciationRate, years),
    );
  return { premiumPounds: premiumAt(age), extraValueLostPounds: -premiumAt(sold) };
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
  readonly charger: ChargerCosts;
  readonly ev: ElectricVehicleCosts;
  readonly avoided: AvoidedCosts;
  /**
   * Count the EV's premium over the equivalent petrol car, its grant and its
   * extra value lost. Off, an EV setup counts only its charger and the energy
   * it saves, petrol and any mileage charge included.
   */
  readonly includeEvPremium: boolean;
  /**
   * Scrap the gas standing charge and move its cost onto the unit rate, after
   * gasStandingChargeEndsAfterYears. Off, it is paid for the whole period.
   */
  readonly scrapGasStandingCharge: boolean;
  /** Years from day one until the gas standing charge is scrapped. */
  readonly gasStandingChargeEndsAfterYears: number;
  /** The years the setups are compared over. */
  readonly periodYears: number;
  /** Energy prices, and so the yearly saving, rise by this share each year above inflation: 0.02 for 2%. */
  readonly energyPriceRise: number;
  /** Money a year from now is worth this much less than money today, in real terms: 0.03 for 3%. */
  readonly discountRate: number;
}

/*
 * Default figures: typical UK installed prices, late 2026, for the default
 * sizes of each device (4 kWp of solar, a 10 kWh battery, an 8 kW heat pump,
 * a 7 kW charger). They rank setups sensibly; a quote replaces them.
 *
 * - Solar: Energy Saving Trust estimate of about £7,600 for 4.5 kWp, scaled
 *   to 4 kWp. Inverter replacement about £1,000, every 12 years or so.
 * - Battery: £4,000 to £8,000 fitted for 10 kWh (Selectra, December 2026).
 * - Heat pump: median installed cost under the Boiler Upgrade Scheme,
 *   2025-26, £13,041 (Nesta). Grant £7,500 for an air source heat pump.
 *   Replacing it later is "a lot less" than the first installation, as only
 *   the unit and some control wiring change (Homebuilding & Renovating), and
 *   gets no grant. No published figure was found: £5,000 is an estimate for
 *   an 8 kW outdoor unit and a day or two of fitting.
 * - Charger: £700 to £1,200 fitted for 7 kW, most £800 to £1,000 (Selectra, 2026).
 * - EV and petrol car: a mid-size petrol car at £35,000, and the EV 10%
 *   dearer at list price, £38,500, so £3,500 more new. After the Electric Car Grant and
 *   dealer discounts, which averaged 11.7% on EVs in April 2026, the average
 *   new EV costs about the same as the average new petrol car: £455 cheaper in
 *   April 2026, £40 dearer in July (Autotrader). List prices are used: lower
 *   the EV's price to enter a dealer discount.
 * - Depreciation: a petrol car keeps about 60% of its value after three
 *   years, about 15% a year on what is left; EVs lose value faster, about half
 *   in three years, so about 20% a year (Cox Automotive and What Car?
 *   forecasts, 2026). That wears the £3,500 premium down to nothing in about
 *   a year and a half, and the EV is taken to be worth no less than the
 *   petrol car after that, so a new EV costs its premium, less the grant.
 * - Used: a 3-year-old EV has reached the petrol car's price, so it costs no
 *   premium, but no grant either. Used EV prices have been rising, up 9.4% in
 *   a year for 3 to 5-year-old EVs in August 2026 while petrol fell (Auto
 *   Trader), so parity is a fair floor.
 * - Mileage charge: Electric Vehicle Excise Duty, 3p a mile for EVs from
 *   April 2028, raised with CPI, so flat in today's money (HM Treasury
 *   consultation response, July 2026); day one is taken as January 2027, so
 *   it starts 15 months in.
 * - Electric Car Grant: up to £3,750 for the most sustainably made EVs (band
 *   1) or £1,500 (band 2), for cars from £37,000 or less, funded to 2030. Most
 *   eligible models are in band 2, so the default is £1,500, applied.
 * - Gas standing charge: to be scrapped, its cost moved onto the unit rate,
 *   "in 2027 or as soon as possible after", by the end of 2027 (HM Treasury,
 *   Budget 2026). Day one is taken as January 2027, so it ends after a year.
 * - Boiler: a gas combi boiler fitted, about £3,000, lasting about 15 years.
 *   Today's boiler is taken as 8 years old, about halfway through its life,
 *   so the first one avoided would have been bought in 7 years' time.
 * - Discount rate: 3%, HM Treasury's Green Book rate for the first 30 years
 *   of a proposal, in real terms (cut from 3.5% by the 2026 discount rate review).
 * - Energy price rise: 2% a year above inflation. Household electricity rose
 *   36% in real terms from 2010 to 2021, about 2.8% a year, while gas fell from
 *   2014 (House of Commons Library); real prices then fell 8% in the year to
 *   mid 2026 (DESNZ Quarterly Energy Prices). A judgement, not a forecast.
 *
 * Energy-saving materials fitted in Great Britain are zero-rated for VAT
 * until 31 March 2027, then 5%; 20% applies to kit bought without fitting.
 */
export const DEFAULT_LIFETIME_COSTS: LifetimeCostParams = {
  solar: {
    pricePounds: 6_800,
    vatRate: 0,
    lifetimeYears: 25,
    inverterReplacementPounds: 1_000,
    inverterLifetimeYears: 12,
  },
  battery: { pricePounds: 6_000, vatRate: 0, lifetimeYears: 12 },
  heatPump: {
    pricePounds: 13_000,
    replacementPounds: 5_000,
    vatRate: 0,
    lifetimeYears: 18,
    grantApplied: true,
    grantPounds: 7_500,
  },
  charger: { pricePounds: 1_000, lifetimeYears: 10 },
  ev: {
    pricePounds: 38_500,
    petrolPricePounds: 35_000,
    depreciationRate: 0.2,
    petrolDepreciationRate: 0.15,
    bought: "new",
    ageWhenBoughtYears: 3,
    lifetimeYears: 12,
    grantApplied: true,
    grantPounds: 1_500,
    mileageChargePencePerMile: 3,
    mileageChargeFromYears: 1.25,
  },
  avoided: {
    boilerPounds: 3_000,
    boilerLifetimeYears: 15,
    boilerAgeYears: 8,
  },
  includeEvPremium: true,
  scrapGasStandingCharge: true,
  gasStandingChargeEndsAfterYears: 1,
  periodYears: 20,
  energyPriceRise: 0.02,
  discountRate: 0.03,
};

/** The lines a setup's costs and savings over the period are broken into. */
export type CostLine =
  | "solar"
  | "inverter"
  | "battery"
  | "heatPump"
  | "grant"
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
  valueLostPounds?: number,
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
      ...(valueLostPounds !== undefined && { valueLostPounds }),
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
        once(withVat(battery.pricePounds, battery.vatRate)),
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
    const { premiumPounds, extraValueLostPounds } = evPremium(ev);
    purchases.push(
      ...repeated(
        "ev",
        ev.lifetimeYears,
        periodMonths,
        once(premiumPounds),
        once(premiumPounds),
        0,
        extraValueLostPounds,
      ),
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

/**
 * A setup's costs and savings over the period, given the devices it has, the
 * yearly saving its simulated year made against the baseline, how far the
 * household drives in a year (for the EV's mileage charge), and the yearly
 * saving once the gas standing charge is scrapped (see
 * costWithoutGasStandingCharge), the same as before if left out.
 */
export function lifetimeCosts(
  params: LifetimeCostParams,
  devices: DeviceSelection,
  yearlySavingPence: number,
  drivingKmPerYear = 0,
  savingWithoutGasStandingChargePence = yearlySavingPence,
): LifetimeCosts {
  const periodYears = Math.max(1, Math.round(params.periodYears));
  const periodMonths = periodYears * MONTHS_PER_YEAR;
  const purchases = purchasesFor(params, devices, periodMonths);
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

  // The saving comes in month by month, rising with energy prices each year, and changes once the
  // gas standing charge is scrapped.
  const gasStandingChargeEndsMonth = params.scrapGasStandingCharge
    ? Math.round(params.gasStandingChargeEndsAfterYears * MONTHS_PER_YEAR)
    : Number.POSITIVE_INFINITY;
  for (let month = 1; month <= periodMonths; month++) {
    const year = Math.floor((month - 1) / MONTHS_PER_YEAR);
    const yearlySavingPounds =
      (month > gasStandingChargeEndsMonth
        ? savingWithoutGasStandingChargePence
        : yearlySavingPence) / 100;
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
    evGrant;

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
