/**
 * What a setup costs to buy and keep running over a period of years, and
 * how long its savings take to pay that back. The simulation runs one year;
 * this module repeats that year's saving over the period, against the cost
 * of buying the devices, replacing any that wear out, and the boiler and
 * petrol car the home no longer needs to buy.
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
 * - Finance payments are taken as fixed in today's money, though a fixed
 *   payment shrinks a little in real terms as prices rise.
 * - A device that wears out within the period is bought again at today's
 *   price (without the grant). Whatever life is left in any device at the
 *   end of the period is credited back, in proportion to its price; a car is
 *   instead sold when replaced, and valued at the end, at its depreciated price.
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

export type CarPurchase = "cash" | "finance";

/** A car bought outright or on finance, and replaced the same way when it is due. */
export interface CarCosts {
  readonly purchase: CarPurchase;
  /** The price paid in cash, VAT included. */
  readonly pricePounds: number;
  /** On finance: paid at the start. */
  readonly depositPounds: number;
  /** On finance: paid each month for the term. */
  readonly monthlyPaymentPounds: number;
  readonly termMonths: number;
  /** Years the household keeps the car before buying another the same way. */
  readonly lifetimeYears: number;
  /**
   * The share of its value the car loses each year, on what is left
   * (declining balance): 0.15 for 15%. Sets what it sells for when it is
   * replaced, and what it is worth at the end of the period.
   */
  readonly depreciationRate: number;
  /** Servicing, maintenance and repairs, each year. */
  readonly servicingPoundsPerYear: number;
  readonly insurancePoundsPerYear: number;
  /** Vehicle excise duty each year after the first. */
  readonly taxPoundsPerYear: number;
  /** Vehicle excise duty for a new car's first year, in place of the yearly rate. */
  readonly firstYearTaxPounds: number;
}

/**
 * An EV, with the government grant. The Electric Car Grant is a discount the
 * dealer takes off the price at the point of sale; on finance it lowers the
 * amount owed. Either way it is credited on day one, for the first EV only.
 */
export interface ElectricVehicleCosts extends CarCosts {
  /** Take a government grant off the first EV. */
  readonly grantApplied: boolean;
  readonly grantPounds: number;
  /** Electric Vehicle Excise Duty, per mile driven, in today's money. */
  readonly mileageChargePencePerMile: number;
  /** Years from day one until the mileage charge starts. */
  readonly mileageChargeFromYears: number;
}

/**
 * What today's home would otherwise spend: its gas boiler wears out and its
 * petrol car is replaced. A setup with a heat pump no longer buys boilers,
 * and one with an EV no longer buys petrol cars, so those are credited.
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
  /** A comparable petrol car, VAT included, bought outright or on finance. */
  readonly petrolCar: CarCosts;
  /**
   * How long the household has had today's petrol car, in years. The next
   * one would have been bought once it had been kept its full term, so that
   * is when it is credited.
   */
  readonly petrolCarAgeYears: number;
}

export interface LifetimeCostParams {
  readonly solar: SolarCosts;
  readonly battery: BatteryCosts;
  readonly heatPump: HeatPumpCosts;
  readonly charger: ChargerCosts;
  readonly ev: ElectricVehicleCosts;
  readonly avoided: AvoidedCosts;
  /**
   * Count the cars themselves: the EV bought and the petrol cars it replaces,
   * with their grant, resale and running costs other than fuel. Off, an EV
   * setup counts only its charger and the energy it saves, petrol included.
   */
  readonly includeVehicleCosts: boolean;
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
 *   dearer at list price, £38,500. After the Electric Car Grant and dealer
 *   discounts, which averaged 11.7% on EVs in April 2026, the average new EV
 *   costs about the same as the average new petrol car: £455 cheaper in April
 *   2026, £40 dearer in July (Autotrader). List prices are used: lower the
 *   EV's to enter a dealer discount. Both are bought on finance by default,
 *   as most new cars are: 10% deposit, the rest over four years at about 8% APR.
 * - Depreciation: a petrol car keeps about 60% of its value after three
 *   years, 15% a year on what is left; EVs lose value faster, about half in
 *   three years, so 20% a year (Cox Automotive and What Car? forecasts, 2026).
 *   Over the 12 years a car is kept, that leaves a petrol car worth about 14%
 *   of its price and an EV about 7%. Resale is on the list price, before any
 *   grant or dealer discount.
 * - Running costs: servicing, maintenance and repairs averaged £4,022 over
 *   five years for EVs and £5,709 for petrol and hybrid cars, across 600 UK
 *   models (Car Expert and Clear Vehicle Data). Insurance: the average motor
 *   premium was £566 in the second quarter of 2026 (ABI); EVs cost 10 to 15%
 *   more to insure (Zego), so £640. Vehicle excise duty, 2026-27: £200 a year
 *   for both, after a first year of £10 for an EV and £560 for a petrol car of
 *   131 to 150 g/km. Electric Vehicle Excise Duty adds 3p a mile for EVs from
 *   April 2028, raised with CPI, so flat in today's money; day one is taken as
 *   January 2027, so it starts 15 months in.
 * - Electric Car Grant: up to £3,750 for the most sustainably made EVs (band
 *   1) or £1,500 (band 2), for cars from £37,000 or less, funded to 2030. Most
 *   eligible models are in band 2, so the default is £1,500, applied.
 * - Boiler: a gas combi boiler fitted, about £3,000, lasting about 15 years.
 *   Today's boiler is taken as 8 years old, about halfway through its life,
 *   so the first one avoided would have been bought in 7 years' time.
 * - Petrol car: today's is taken as 6 years into the 12 it is kept, halfway
 *   as for the boiler, so the next one would have been bought in 6 years' time.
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
    purchase: "finance",
    pricePounds: 38_500,
    depositPounds: 3_850,
    monthlyPaymentPounds: 847,
    termMonths: 48,
    lifetimeYears: 12,
    depreciationRate: 0.2,
    servicingPoundsPerYear: 800,
    insurancePoundsPerYear: 640,
    taxPoundsPerYear: 200,
    firstYearTaxPounds: 10,
    grantApplied: true,
    grantPounds: 1_500,
    mileageChargePencePerMile: 3,
    mileageChargeFromYears: 1.25,
  },
  avoided: {
    boilerPounds: 3_000,
    boilerLifetimeYears: 15,
    boilerAgeYears: 8,
    petrolCar: {
      purchase: "finance",
      pricePounds: 35_000,
      depositPounds: 3_500,
      monthlyPaymentPounds: 770,
      termMonths: 48,
      lifetimeYears: 12,
      depreciationRate: 0.15,
      servicingPoundsPerYear: 1_140,
      insurancePoundsPerYear: 566,
      taxPoundsPerYear: 200,
      firstYearTaxPounds: 560,
    },
    petrolCarAgeYears: 6,
  },
  // Off by default: what a car costs to buy and keep depends on choices beyond energy.
  includeVehicleCosts: false,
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
  | "boiler"
  | "petrolCar"
  | "evResale"
  | "evRunning"
  | "petrolCarRunning"
  | "petrolCarSold"
  | "petrolCarResale"
  | "leftOver"
  | "energy";

/** A setup's money over the period. Positive is spent, negative is saved or credited. */
export type CostBreakdown = Readonly<Record<CostLine, number>>;

export interface LifetimeCosts {
  /** Paid on day one for the devices: prices with VAT, less the grants; an EV on finance counts its deposit. */
  readonly upfrontPounds: number;
  /** The same, less the boiler and petrol car the home no longer buys on day one. */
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
  /**
   * A car is sold when it is replaced, and valued at the end of the period, at
   * its depreciated price instead of by the life left in it. Negative for a
   * car the home no longer buys, as that sale no longer happens.
   */
  readonly resale?: {
    readonly line: CostLine;
    /** Where the car's running costs go: a new car's first-year tax lands here. */
    readonly runningLine: CostLine;
    readonly car: CarCosts;
    readonly sign: number;
  };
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
  resale?: Purchase["resale"],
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
      ...(resale && { resale }),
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

/** What a car costs, when: all at once, or a deposit then monthly payments. Negated for one not bought. */
function carPayments(car: CarCosts, sign = 1): Purchase["payments"] {
  if (car.purchase === "cash") return [{ afterMonths: 0, pounds: sign * car.pricePounds }];
  return [
    { afterMonths: 0, pounds: sign * car.depositPounds },
    ...Array.from({ length: Math.round(car.termMonths) }, (_, index) => ({
      afterMonths: index + 1,
      pounds: sign * car.monthlyPaymentPounds,
    })),
  ];
}

/** What a car is worth, in today's money, after this many months. */
function carValue(car: CarCosts, months: number): number {
  return car.pricePounds * (1 - car.depreciationRate) ** (months / MONTHS_PER_YEAR);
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
  if (devices.ev && params.includeVehicleCosts) {
    purchases.push(
      ...repeated("ev", ev.lifetimeYears, periodMonths, carPayments(ev), carPayments(ev), 0, {
        line: "evResale",
        runningLine: "evRunning",
        car: ev,
        sign: 1,
      }),
      // Credited when today's petrol car would have been replaced, then each time its successor would.
      ...repeated(
        "petrolCar",
        avoided.petrolCar.lifetimeYears,
        periodMonths,
        carPayments(avoided.petrolCar, -1),
        carPayments(avoided.petrolCar, -1),
        monthsLeft(avoided.petrolCar.lifetimeYears, avoided.petrolCarAgeYears),
        {
          line: "petrolCarResale",
          runningLine: "petrolCarRunning",
          car: avoided.petrolCar,
          sign: -1,
        },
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
    boiler: 0,
    petrolCar: 0,
    evResale: 0,
    evRunning: 0,
    petrolCarRunning: 0,
    petrolCarSold: 0,
    petrolCarResale: 0,
    leftOver: 0,
    energy: 0,
  };
}

const KM_PER_MILE = 1.609344;

/** What a car costs to keep each year, apart from fuel or charging. */
function runningPoundsPerYear(car: CarCosts): number {
  return car.servicingPoundsPerYear + car.insurancePoundsPerYear + car.taxPoundsPerYear;
}

/**
 * A setup's costs and savings over the period, given the devices it has, the
 * yearly saving its simulated year made against the baseline, and how far the
 * household drives in a year (for the EV's mileage charge).
 */
export function lifetimeCosts(
  params: LifetimeCostParams,
  devices: DeviceSelection,
  yearlySavingPence: number,
  drivingKmPerYear = 0,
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
  const cars = devices.ev && params.includeVehicleCosts;
  const evGrant = cars && params.ev.grantApplied ? -params.ev.grantPounds : 0;
  record(0, "evGrant", evGrant);

  for (const purchase of purchases) {
    let total = 0;
    for (const { afterMonths, pounds } of purchase.payments) {
      total += pounds;
      // Payments beyond the period are still owed: they land on its last month.
      const month = Math.min(periodMonths, purchase.month + afterMonths);
      record(month, purchase.line, pounds);
    }
    if (purchase.resale) {
      // Sold when it is replaced, or valued at the end of the period if that comes first.
      const { line, runningLine, car, sign } = purchase.resale;
      // A new car's first year of tax is at its own rate.
      record(purchase.month, runningLine, sign * (car.firstYearTaxPounds - car.taxPoundsPerYear));
      const soldMonth = Math.min(periodMonths, purchase.month + purchase.lifetimeMonths);
      record(soldMonth, line, -sign * carValue(car, soldMonth - purchase.month));
      continue;
    }
    // Life left at the end of the period is worth its share of what was paid.
    const leftMonths = purchase.month + purchase.lifetimeMonths - periodMonths;
    if (leftMonths > 0) {
      record(periodMonths, "leftOver", -(total * leftMonths) / purchase.lifetimeMonths);
    }
  }

  if (cars) {
    // Today's petrol car is sold on day one for what it is worth at its age. The home would
    // otherwise have sold it when it was replaced, or kept it to the end of the period.
    const { petrolCar, petrolCarAgeYears } = params.avoided;
    const ageMonths = Math.max(0, Math.round(petrolCarAgeYears * MONTHS_PER_YEAR));
    const keptMonths = Math.min(
      periodMonths,
      monthsLeft(petrolCar.lifetimeYears, petrolCarAgeYears),
    );
    record(0, "petrolCarSold", -carValue(petrolCar, ageMonths));
    record(keptMonths, "petrolCarResale", carValue(petrolCar, ageMonths + keptMonths));
  }

  if (cars) {
    // Running costs month by month: the EV's, with its mileage charge once that starts, and
    // the petrol car's, which the home no longer pays.
    const { ev, avoided } = params;
    const mileageFromMonth = Math.round(ev.mileageChargeFromYears * MONTHS_PER_YEAR);
    const mileagePounds =
      ((drivingKmPerYear / KM_PER_MILE) * (ev.mileageChargePencePerMile / 100)) / MONTHS_PER_YEAR;
    for (let month = 1; month <= periodMonths; month++) {
      const charge = month > mileageFromMonth ? mileagePounds : 0;
      record(month, "evRunning", runningPoundsPerYear(ev) / MONTHS_PER_YEAR + charge);
      record(month, "petrolCarRunning", -runningPoundsPerYear(avoided.petrolCar) / MONTHS_PER_YEAR);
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
      .filter(
        (purchase) => purchase.first && purchase.line !== "boiler" && purchase.line !== "petrolCar",
      )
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
 * Last rather than first, so an EV on finance, ahead on day one because no
 * petrol car was bought, is not paid back until the payments are behind it.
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
