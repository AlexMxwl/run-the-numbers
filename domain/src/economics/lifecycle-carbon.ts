/**
 * A setup's carbon over the same period as its costs, counting the carbon
 * of making its devices as well as the carbon of running them. The
 * simulation gives one year's operational carbon; this module repeats it
 * over the period and adds the embodied carbon of each device bought, on
 * the same timeline as the costs: bought on day one, bought again each time
 * it wears out, with the share of life left at the end of the period
 * credited back.
 *
 * The baseline is counted the same way. Today's boiler wears out and today's
 * petrol car is replaced within the period, and making their successors
 * emits carbon too. A setup with a heat pump no longer buys boilers, and one
 * with an EV no longer buys petrol cars; a setup without them still does.
 *
 * Unlike the costs, which count only an EV's premium over a petrol car, both
 * whole cars are counted here: whether an EV is greener once it is made is
 * a question this comparison is for. A car is kept as long as the costs say
 * the household keeps its car, and the first petrol car the baseline buys
 * comes when today's is due for replacement, given its age.
 *
 * Simplifications, on purpose for a first version:
 * - Gas and petrol emit the same every year as in the simulated year. Only
 *   the grid's carbon changes from year to year, along the pathway chosen
 *   (see grid-pathways.ts): with none, every year emits as the simulated one.
 * - Devices made later in the period are counted at today's embodied carbon,
 *   though a cleaner grid would make some of them cleaner to make.
 * - Carbon is not discounted: a tonne in year 20 counts the same as one today.
 * - A car's embodied carbon is shared between its owners by the share of
 *   its working life each uses (see carShare): there is no single consensus
 *   in life-cycle assessment on second-hand goods, and this treats new and
 *   used cars alike.
 * - Refrigerant leaking from a heat pump in use, and recycling at the end of
 *   a device's life, are left out.
 */
import {
  MONTHS_PER_YEAR,
  type LifetimeCostParams,
  monthsLeft,
  paybackYears,
} from "./lifetime-costs.ts";
import type { DeviceSelection } from "#src/simulation/household.ts";

/** The carbon of making each device, kgCO2e: per unit, or per unit of size where it scales. */
export interface EmbodiedCarbonParams {
  /** Panels, mounting, cabling and the first inverter, per kWp of panels. */
  readonly solarKgPerKWp: number;
  /** Each replacement inverter. */
  readonly inverterKg: number;
  /** A home battery, per kWh of usable capacity, inverter and enclosure included. */
  readonly batteryKgPerKWh: number;
  /** An air source heat pump, first or replacement. */
  readonly heatPumpKg: number;
  /** A home EV charger. */
  readonly chargerKg: number;
  /** An EV without its traction battery. */
  readonly evKg: number;
  /** The EV's traction battery, per kWh of its capacity. */
  readonly evBatteryKgPerKWh: number;
  /** A gas combi boiler. */
  readonly boilerKg: number;
  /** A comparable petrol car. */
  readonly petrolCarKg: number;
  /** Years a car is driven, by all its owners, before it is scrapped. */
  readonly carWorkingLifeYears: number;
  /**
   * How long the household has had today's petrol car. The next is bought
   * once it has been kept as long as a car is kept.
   */
  readonly todaysCarAgeYears: number;
}

/*
 * Default figures, from published life-cycle assessments. Each is uncertain
 * by tens of percent; a figure for the exact product replaces it.
 *
 * - Solar: 35.8 gCO2e/kWh for a mono-Si rooftop system in Europe, over 30
 *   years at 976 kWh/kWp a year, inverter replacement included (IEA PVPS
 *   Task 12, LCA fact sheet, 2023 update). That is about 1,050 kgCO2e/kWp;
 *   1,000 is taken for the system with its first inverter.
 * - Inverter: no study separating a home inverter was found. 150 kgCO2e is an
 *   estimate, within the share of the IEA PVPS figure that is not the panels
 *   (15.6 of the 35.8 g/kWh, about 460 kgCO2e/kWp over 30 years).
 * - Battery: LFP cells, median 62 kgCO2e/kWh (Peiseler et al., 2024, "Carbon
 *   footprint distributions of lithium-ion batteries and their materials",
 *   Nature Communications 15, 10301), plus an allowance for the pack, its
 *   electronics and enclosure: 80 kgCO2e/kWh.
 * - Heat pump: about 1,500 kgCO2e for a 7 kW air source heat pump (CIBSE
 *   TM65 method, a little over 200 kgCO2e/kW), and 1,563 kgCO2e in a
 *   peer-reviewed study cited by Carbon Brief ("Factcheck: 18 misleading
 *   myths about heat pumps", 2023): 1,600 for the default 8 kW.
 * - Charger: 65 kgCO2e from cradle to grave for a 7.4 kW Wallbox Pulsar Plus
 *   (Wallbox life-cycle assessment).
 * - EV and petrol car: medium-segment cars in the EU, 2025 (ICCT, "Life-cycle
 *   greenhouse gas emissions from passenger cars in the European Union",
 *   July 2025). Vehicle production and recycling without the battery is 6.5
 *   tCO2e for a battery electric car and 7.2 tCO2e for a petrol car. EU
 *   NMC622 batteries come to 72.8 kgCO2e/kWh, so 73. The EV's battery size
 *   is the one set for the EV: 4.4 tCO2e for the default 60 kWh.
 * - Car working life: 16 years. Cars scrapped in the UK in 2025 averaged
 *   16.6 years old (Car.co.uk scrap car report, 461,991 cars); ICCT assumes
 *   20 for the EU.
 * - Today's car: 6 years into the 12 a car is kept, halfway, as today's
 *   boiler is 8 years into its 15.
 * - Boiler: about 9 kgCO2e per kg of product across UK heating products
 *   (CIBSE research behind TM65.1, 2021), so about 300 kgCO2e for a 30 to 35
 *   kg wall-hung combi. A heavier 79 kg floor-standing boiler's EPD gives 417
 *   kgCO2e to the factory gate (Groupe Atlantic, PEP SCGA-00267).
 */
export const DEFAULT_EMBODIED_CARBON: EmbodiedCarbonParams = {
  solarKgPerKWp: 1_000,
  inverterKg: 150,
  batteryKgPerKWh: 80,
  heatPumpKg: 1_600,
  chargerKg: 65,
  evKg: 6_500,
  evBatteryKgPerKWh: 73,
  boilerKg: 300,
  petrolCarKg: 7_200,
  carWorkingLifeYears: 16,
  todaysCarAgeYears: 6,
};

/** How old each car is when the household buys it, new or used, as the costs say: both cars alike. */
function carAgeWhenBought(costs: LifetimeCostParams): number {
  return costs.ev.bought === "used" ? costs.ev.ageWhenBoughtYears : 0;
}

/**
 * The share of a car's embodied carbon a household carries: the share of
 * the car's working life it uses, from the age it was bought at for the
 * years it is kept, and none once the car is past its working life. Life
 * left at the end of the period is then credited from this share, as for
 * any device.
 */
export function carShare(
  workingLifeYears: number,
  ageWhenBoughtYears: number,
  keptYears: number,
): number {
  if (workingLifeYears <= 0) return 1;
  const used = Math.min(keptYears, Math.max(0, workingLifeYears - ageWhenBoughtYears));
  return Math.max(0, used) / workingLifeYears;
}

/** The sizes embodied carbon scales with. A device that is not in the setup can have any size. */
export interface DeviceSizes {
  readonly solarKWp: number;
  readonly batteryKWh: number;
  readonly evBatteryKWh: number;
}

/** The lines a setup's carbon over the period is broken into. */
export type CarbonLine =
  | "solar"
  | "inverter"
  | "battery"
  | "heatPump"
  | "charger"
  | "ev"
  | "boiler"
  | "petrolCar"
  | "leftOver"
  | "operational";

/**
 * The lines one year's own emissions are broken into, for the setup or the
 * baseline: each device made, the life left in them credited at the end, and
 * the energy used. Energy in use is split into grid electricity and gas and
 * petrol when the grid's part is known, and is all `inUse` when it is not.
 */
export type EmissionLine =
  | Exclude<CarbonLine, "operational">
  | "electricity"
  | "gasAndPetrol"
  | "inUse";

export type EmissionsBreakdown = Readonly<Record<EmissionLine, number>>;

/** What the setup and the baseline each emit in one year, kgCO2e, line by line. */
export interface YearEmissions {
  readonly system: EmissionsBreakdown;
  readonly baseline: EmissionsBreakdown;
}

/** A setup's carbon over the period, kgCO2e. Positive is emitted, negative is credited. */
export type CarbonBreakdown = Readonly<Record<CarbonLine, number>>;

export interface LifecycleCarbon {
  /** Making the setup's new devices, on day one. None for today's home. */
  readonly upfrontKg: number;
  /** Making every device over the period, replacements included, less the life left at the end. */
  readonly embodiedKg: number;
  /** Electricity, gas and petrol over the period. */
  readonly operationalKg: number;
  /** Embodied plus operational. */
  readonly lifetimeKg: number;
  /** The same for the baseline: today's home, with its boiler and petrol car replaced as they wear out. */
  readonly baselineLifetimeKg: number;
  /** The baseline's lifetime carbon less this setup's: positive means this setup emits less. */
  readonly reductionKg: number;
  /** The reduction as a share of the baseline's lifetime carbon. Null when the baseline emits nothing. */
  readonly reductionShare: number | null;
  /**
   * Years until the carbon saved in use has made up for the extra carbon of
   * making the devices, for good, to the month. 0 when there is none to make
   * up; null when the period ends first.
   */
  readonly paybackYears: number | null;
  /** This setup's own carbon, line by line. Adds up to lifetimeKg. */
  readonly breakdown: CarbonBreakdown;
  /**
   * Against the baseline, for day one and then each year of the period:
   * periodYears + 1 entries. Positive is carbon emitted beyond the
   * baseline's: making the setup's devices. Negative is carbon saved: in use,
   * by the boilers and petrol cars not made (on their own lines), and by the
   * life left at the end. A boiler or petrol car both make nets to zero.
   */
  readonly yearlyBreakdown: readonly CarbonBreakdown[];
  /** The reduction so far at the end of each year, year 0 first: periodYears + 1 entries. */
  readonly yearlyReductionKg: readonly number[];
  /**
   * What the setup and the baseline each emit, for day one and then each
   * year of the period: periodYears + 1 entries. The life left in devices is
   * credited in the last year. Summed, the setup's come to lifetimeKg and the
   * baseline's to baselineLifetimeKg.
   */
  readonly yearlyEmissions: readonly YearEmissions[];
}

/** The grid's part of the simulated year's carbon, and how it changes year by year. */
export interface GridCarbon {
  /** The setup's carbon from imported electricity in the simulated year, kgCO2e. */
  readonly gridKg: number;
  /** The baseline's carbon from imported electricity in the simulated year, kgCO2e. */
  readonly baselineGridKg: number;
  /**
   * The factor on the grid's carbon for each year of the period, first year
   * first (see gridCarbonFactors). A year past the end of the list keeps the last factor.
   */
  readonly factors: readonly number[];
}

/** The grid's carbon in each year of the period as a factor; 1 throughout without a pathway. */
function factorFor(grid: GridCarbon | undefined, year: number): number {
  if (grid === undefined || grid.factors.length === 0) return 1;
  return grid.factors[Math.min(year, grid.factors.length) - 1]!;
}

/** One device made: its carbon, when, and how long it lasts. */
interface Made {
  readonly line: CarbonLine;
  readonly month: number;
  readonly kg: number;
  readonly lifetimeMonths: number;
}

/** A device made at a start month, then again each time it wears out within the period. */
function repeated(
  line: CarbonLine,
  kg: number,
  lifetimeYears: number,
  periodMonths: number,
  startMonth = 0,
): Made[] {
  const lifetimeMonths = Math.max(1, Math.round(lifetimeYears * MONTHS_PER_YEAR));
  const made: Made[] = [];
  for (let month = startMonth; month < periodMonths; month += lifetimeMonths) {
    made.push({ line, month, kg, lifetimeMonths });
  }
  return made;
}

/** Today's boiler and petrol car, replaced as they wear out: the baseline's, and a setup's that keeps them. */
function fossilDevices(
  carbon: EmbodiedCarbonParams,
  costs: LifetimeCostParams,
  periodMonths: number,
  boiler: boolean,
  petrolCar: boolean,
): Made[] {
  const { avoided } = costs;
  return [
    ...(boiler
      ? repeated(
          "boiler",
          carbon.boilerKg,
          avoided.boilerLifetimeYears,
          periodMonths,
          monthsLeft(avoided.boilerLifetimeYears, avoided.boilerAgeYears),
        )
      : []),
    ...(petrolCar
      ? repeated(
          "petrolCar",
          carbon.petrolCarKg *
            carShare(carbon.carWorkingLifeYears, carAgeWhenBought(costs), costs.ev.lifetimeYears),
          costs.ev.lifetimeYears,
          periodMonths,
          monthsLeft(costs.ev.lifetimeYears, carbon.todaysCarAgeYears),
        )
      : []),
  ];
}

/** The setup's own new devices, made over the period. */
function newDevices(
  carbon: EmbodiedCarbonParams,
  costs: LifetimeCostParams,
  devices: DeviceSelection,
  sizes: DeviceSizes,
  periodMonths: number,
): Made[] {
  const { solar, battery, heatPump, charger, ev } = costs;
  const made: Made[] = [];
  if (devices.solar) {
    const panelsMonths = Math.max(1, Math.round(solar.lifetimeYears * MONTHS_PER_YEAR));
    made.push(
      ...repeated(
        "solar",
        carbon.solarKgPerKWp * sizes.solarKWp,
        solar.lifetimeYears,
        periodMonths,
      ),
    );
    if (solar.inverterLifetimeYears > 0) {
      made.push(
        ...repeated(
          "inverter",
          carbon.inverterKg,
          solar.inverterLifetimeYears,
          periodMonths,
        ).filter(
          // Day one's inverter is in the solar figure, and new panels come with a new inverter.
          (inverter) => inverter.month > 0 && inverter.month % panelsMonths !== 0,
        ),
      );
    }
  }
  if (devices.battery) {
    made.push(
      ...repeated(
        "battery",
        carbon.batteryKgPerKWh * sizes.batteryKWh,
        battery.lifetimeYears,
        periodMonths,
      ),
    );
  }
  if (devices.heatPump) {
    made.push(...repeated("heatPump", carbon.heatPumpKg, heatPump.lifetimeYears, periodMonths));
  }
  if (devices.ev) {
    made.push(
      ...repeated(
        "ev",
        (carbon.evKg + carbon.evBatteryKgPerKWh * sizes.evBatteryKWh) *
          carShare(carbon.carWorkingLifeYears, carAgeWhenBought(costs), ev.lifetimeYears),
        ev.lifetimeYears,
        periodMonths,
      ),
      ...repeated("charger", carbon.chargerKg, charger.lifetimeYears, periodMonths),
    );
  }
  return made;
}

/** The life left in a device at the end of the period, as its share of the carbon of making it. */
function leftOverKg(made: Made, periodMonths: number): number {
  const leftMonths = made.month + made.lifetimeMonths - periodMonths;
  return leftMonths > 0 ? (made.kg * leftMonths) / made.lifetimeMonths : 0;
}

function emptyEmissions(): Record<EmissionLine, number> {
  return {
    solar: 0,
    inverter: 0,
    battery: 0,
    heatPump: 0,
    charger: 0,
    ev: 0,
    boiler: 0,
    petrolCar: 0,
    leftOver: 0,
    electricity: 0,
    gasAndPetrol: 0,
    inUse: 0,
  };
}

function emptyBreakdown(): Record<CarbonLine, number> {
  return {
    solar: 0,
    inverter: 0,
    battery: 0,
    heatPump: 0,
    charger: 0,
    ev: 0,
    boiler: 0,
    petrolCar: 0,
    leftOver: 0,
    operational: 0,
  };
}

/**
 * A setup's carbon over the period of the costs, embodied and operational,
 * and how it compares with the baseline's.
 *
 * @param costs Gives the period, how long each device lasts, how long a car
 *   is kept, and the age of today's boiler.
 * @param yearlyCarbonKg The setup's simulated year: electricity, gas and petrol.
 * @param baselineYearlyCarbonKg The baseline's simulated year.
 * @param drives Whether driving is counted at all: if not, no petrol car is
 *   bought, by the baseline or by the setup.
 * @param grid The grid's part of each simulated year, and how it changes over
 *   the period. Without it, every year emits the same as the simulated year.
 */
export function lifecycleCarbon(
  carbon: EmbodiedCarbonParams,
  costs: LifetimeCostParams,
  devices: DeviceSelection,
  sizes: DeviceSizes,
  yearlyCarbonKg: number,
  baselineYearlyCarbonKg: number,
  drives: boolean,
  grid?: GridCarbon,
): LifecycleCarbon {
  const periodYears = Math.max(1, Math.round(costs.periodYears));
  const periodMonths = periodYears * MONTHS_PER_YEAR;
  const own = newDevices(carbon, costs, devices, sizes, periodMonths);
  const system = [
    ...own,
    ...fossilDevices(carbon, costs, periodMonths, !devices.heatPump, drives && !devices.ev),
  ];
  const baseline = fossilDevices(carbon, costs, periodMonths, true, drives);

  const breakdown = emptyBreakdown();
  // The reduction against the baseline made in each month, month 0 being day one.
  const reduction: number[] = Array.from({ length: periodMonths + 1 }, () => 0);
  // Day one, then each year: the carbon emitted (+) or saved (−) against the baseline during it.
  const yearly = Array.from({ length: periodYears + 1 }, emptyBreakdown);
  /** Carbon emitted (+) or saved (−) against the baseline at the end of a month, on one line. */
  const record = (month: number, line: CarbonLine, kg: number) => {
    reduction[month] = reduction[month]! - kg;
    yearly[Math.ceil(month / MONTHS_PER_YEAR)]![line] += kg;
  };
  // Each side's own emissions, day one and then each year.
  const systemYears = Array.from({ length: periodYears + 1 }, emptyEmissions);
  const baselineYears = Array.from({ length: periodYears + 1 }, emptyEmissions);
  const yearOf = (month: number) => Math.ceil(month / MONTHS_PER_YEAR);
  for (const made of system) {
    const left = leftOverKg(made, periodMonths);
    systemYears[yearOf(made.month)]![made.line as EmissionLine] += made.kg;
    systemYears[periodYears]!.leftOver -= left;
    breakdown[made.line] += made.kg;
    breakdown.leftOver -= left;
    record(made.month, made.line, made.kg);
    record(periodMonths, "leftOver", -left);
  }
  // A boiler or petrol car the setup still buys is made by the baseline too, so the two cancel.
  let baselineEmbodiedKg = 0;
  for (const made of baseline) {
    const left = leftOverKg(made, periodMonths);
    baselineEmbodiedKg += made.kg - left;
    baselineYears[yearOf(made.month)]![made.line as EmissionLine] += made.kg;
    baselineYears[periodYears]!.leftOver -= left;
    record(made.month, made.line, -made.kg);
    record(periodMonths, "leftOver", left);
  }
  // Each year's carbon in use: the simulated year's, with the grid's part scaled for that year.
  const inUse = (year: number) =>
    yearlyCarbonKg + (grid?.gridKg ?? 0) * (factorFor(grid, year) - 1);
  const baselineInUse = (year: number) =>
    baselineYearlyCarbonKg + (grid?.baselineGridKg ?? 0) * (factorFor(grid, year) - 1);
  let operationalKg = 0;
  let baselineOperationalKg = 0;
  for (let year = 1; year <= periodYears; year++) {
    operationalKg += inUse(year);
    baselineOperationalKg += baselineInUse(year);
    if (grid === undefined) {
      systemYears[year]!.inUse += inUse(year);
      baselineYears[year]!.inUse += baselineInUse(year);
    } else {
      const factor = factorFor(grid, year);
      systemYears[year]!.electricity += grid.gridKg * factor;
      systemYears[year]!.gasAndPetrol += yearlyCarbonKg - grid.gridKg;
      baselineYears[year]!.electricity += grid.baselineGridKg * factor;
      baselineYears[year]!.gasAndPetrol += baselineYearlyCarbonKg - grid.baselineGridKg;
    }
  }
  // Carbon saved in use comes in month by month.
  for (let month = 1; month <= periodMonths; month++) {
    const year = Math.ceil(month / MONTHS_PER_YEAR);
    record(month, "operational", -(baselineInUse(year) - inUse(year)) / MONTHS_PER_YEAR);
  }
  breakdown.operational = operationalKg;

  let running = 0;
  const position = reduction.map((kg) => (running += kg));
  const embodiedKg = system.reduce((sum, made) => sum + made.kg, 0) + breakdown.leftOver;
  const lifetimeKg = embodiedKg + breakdown.operational;
  const baselineLifetimeKg = baselineEmbodiedKg + baselineOperationalKg;
  const reductionKg = baselineLifetimeKg - lifetimeKg;
  return {
    upfrontKg: own.filter((made) => made.month === 0).reduce((sum, made) => sum + made.kg, 0),
    embodiedKg,
    operationalKg: breakdown.operational,
    lifetimeKg,
    baselineLifetimeKg,
    reductionKg,
    reductionShare: baselineLifetimeKg > 0 ? reductionKg / baselineLifetimeKg : null,
    paybackYears: paybackYears(position),
    breakdown,
    yearlyBreakdown: yearly,
    yearlyReductionKg: position.filter((_, month) => month % MONTHS_PER_YEAR === 0),
    yearlyEmissions: systemYears.map((own, year) => ({
      system: own,
      baseline: baselineYears[year]!,
    })),
  };
}
