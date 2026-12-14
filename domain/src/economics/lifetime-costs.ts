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
 *   end of the period is credited back, in proportion to its price.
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

/**
 * A battery's price, fitted, in two parts: what any battery costs to fit
 * whatever its size (an AC battery's own inverter, labour, electrical work),
 * and what each kWh of modules adds. AC-coupled with its own inverter, or
 * DC-coupled.
 */
export interface BatteryCosts {
  /** The part of the price that does not depend on size, before VAT. */
  readonly fixedPounds: number;
  /** What each kWh of usable capacity adds, before VAT. */
  readonly perKWhPounds: number;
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
}

export interface LifetimeCostParams {
  readonly solar: SolarCosts;
  readonly battery: BatteryCosts;
  readonly heatPump: HeatPumpCosts;
  readonly charger: ChargerCosts;
  readonly ev: ElectricVehicleCosts;
  readonly avoided: AvoidedCosts;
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
 * - Battery: £4,000 to £8,000 fitted for 10 kWh (Selectra, December 2026),
 *   split into £1,500 that any battery costs to fit and £450 a kWh, so 10 kWh
 *   is still £6,000. Battery cells and modules are 45–60% of an installed
 *   price and scale with kWh; the inverter, labour and electrical work are
 *   largely fixed (Best Builders, September 2026). The split matches their
 *   installed ranges: £3,750 for 5 kWh against £2,500–£4,000, and £9,375 for
 *   17.5 kWh against £9,000–£14,000 for 15–20 kWh stacked.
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
 * - Electric Car Grant: up to £3,750 for the most sustainably made EVs (band
 *   1) or £1,500 (band 2), for cars from £37,000 or less, funded to 2030. Most
 *   eligible models are in band 2, so the default is £1,500, applied.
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
  battery: { fixedPounds: 1_500, perKWhPounds: 450, vatRate: 0, lifetimeYears: 12 },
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
    grantApplied: true,
    grantPounds: 1_500,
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
    },
  },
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
   * Years until the discounted energy savings have paid back the first purchases, to
   * the month. 0 when nothing is owed; null when the period ends first.
   * Replacements later in the period are left out, as they come out of
   * savings already made.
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

const MONTHS_PER_YEAR = 12;

/** One purchase: money out at given months, and how long what was bought lasts. */
interface Purchase {
  readonly line: CostLine;
  readonly month: number;
  /** Positive is spent, negative is a credit (an avoided purchase). Months from the purchase. */
  readonly payments: readonly { readonly afterMonths: number; readonly pounds: number }[];
  readonly lifetimeMonths: number;
  /** Whether this is the first of its kind, for the payback. */
  readonly first: boolean;
}

const withVat = (pounds: number, vatRate: VatRate) => pounds * (1 + vatRate);

/** A battery of this usable capacity, fitted, before VAT. */
export function batteryPricePounds(battery: BatteryCosts, capacityKWh: number): number {
  return battery.fixedPounds + battery.perKWhPounds * capacityKWh;
}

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
        Math.max(
          0,
          Math.round((avoided.boilerLifetimeYears - avoided.boilerAgeYears) * MONTHS_PER_YEAR),
        ),
      ),
    );
  }
  if (devices.ev) {
    purchases.push(
      ...repeated("ev", ev.lifetimeYears, periodMonths, carPayments(ev)),
      ...repeated("charger", charger.lifetimeYears, periodMonths, once(charger.pricePounds)),
      ...repeated(
        "petrolCar",
        avoided.petrolCar.lifetimeYears,
        periodMonths,
        carPayments(avoided.petrolCar, -1),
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
    leftOver: 0,
    energy: 0,
  };
}

/**
 * A setup's costs and savings over the period, given the devices it has, the
 * usable capacity of its battery if it has one, and the yearly saving its
 * simulated year made against the baseline.
 */
export function lifetimeCosts(
  params: LifetimeCostParams,
  devices: DeviceSelection,
  batteryKWh: number,
  yearlySavingPence: number,
): LifetimeCosts {
  const periodYears = Math.max(1, Math.round(params.periodYears));
  const periodMonths = periodYears * MONTHS_PER_YEAR;
  const purchases = purchasesFor(params, devices, batteryKWh, periodMonths);
  const grant = devices.heatPump && params.heatPump.grantApplied ? -params.heatPump.grantPounds : 0;

  // Money out (+) or in (−) at the end of each month, month 0 being day one.
  const all: number[] = Array.from({ length: periodMonths + 1 }, () => 0);
  const firstOnly: number[] = [...all];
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
  add(firstOnly, 0, grant);
  const evGrant = devices.ev && params.ev.grantApplied ? -params.ev.grantPounds : 0;
  record(0, "evGrant", evGrant);
  add(firstOnly, 0, evGrant);

  for (const purchase of purchases) {
    let total = 0;
    for (const { afterMonths, pounds } of purchase.payments) {
      total += pounds;
      // Payments beyond the period are still owed: they land on its last month.
      const month = Math.min(periodMonths, purchase.month + afterMonths);
      record(month, purchase.line, pounds);
      if (purchase.first) add(firstOnly, month, pounds);
    }
    // Life left at the end of the period is worth its share of what was paid.
    const leftMonths = purchase.month + purchase.lifetimeMonths - periodMonths;
    if (leftMonths > 0) {
      record(periodMonths, "leftOver", -(total * leftMonths) / purchase.lifetimeMonths);
    }
  }

  // The saving comes in month by month, rising with energy prices each year.
  const yearlySavingPounds = yearlySavingPence / 100;
  for (let month = 1; month <= periodMonths; month++) {
    const year = Math.floor((month - 1) / MONTHS_PER_YEAR);
    const saved = (yearlySavingPounds * (1 + params.energyPriceRise) ** year) / MONTHS_PER_YEAR;
    record(month, "energy", -saved);
    add(firstOnly, month, -saved);
  }

  const position = (flows: readonly number[]) => {
    let running = 0;
    return flows.map((flow) => (running -= flow));
  };
  const allPosition = position(all);
  const firstPosition = position(firstOnly);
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
    netUpfrontPounds: -firstPosition[0]!,
    paybackYears: paybackYears(firstPosition),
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
function paybackYears(position: readonly number[]): number | null {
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
