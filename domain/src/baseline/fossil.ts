/**
 * A fossil-fuel baseline: the same home heated by a gas boiler and driven
 * by a petrol car, with no solar or battery. It is the "before" picture, so
 * a system's savings can be shown against the way most UK homes run today.
 *
 * Heating uses the same building and hot water cylinder models as the heat
 * pump, so both serve exactly the same heat demand; only the fuel, its
 * conversion efficiency, its price and its carbon differ. The car drives the
 * same trips the electric vehicle would.
 */
import type { Conditions } from "#src/shared/conditions.ts";
import { STEP_HOURS, STEPS_PER_DAY, monthOfStep } from "#src/shared/time.ts";
import type { Cooker, CookingParams } from "#src/simulation/devices/cooking.ts";
import { ApplianceLoad, type ApplianceLoadParams } from "#src/simulation/devices/appliance-load.ts";
import { Building, type BuildingParams } from "#src/simulation/devices/building.ts";
import { HotWaterTank, type HotWaterParams } from "#src/simulation/devices/hot-water.ts";
import { type VehicleUse, goesOut, tripKm } from "#src/simulation/devices/vehicle-use.ts";

export interface BoilerParams {
  /**
   * Share of the gas's energy that ends up as useful heat, over a year, 0 to
   * 1. Condensing boilers are rated near 90%, but often run hotter than they
   * need to in real homes and achieve less.
   */
  readonly efficiency: number;
  /** Most heat it can deliver, kW. */
  readonly maxOutputKW: number;
}

export interface PetrolCarParams {
  /** Fuel used per 100 km driven, litres. */
  readonly litresPer100Km: number;
}

export interface FuelPrices {
  /** Gas price per kWh of gas burned, pence. */
  readonly gasPencePerKWh: number;
  /** Paid every day the home has a gas supply, pence. */
  readonly gasStandingChargePencePerDay: number;
  /**
   * Scrap the gas standing charge and move its cost onto the unit rate, as
   * the UK Government plans to: see gasUnitPrices.
   */
  readonly scrapGasStandingCharge: boolean;
  /**
   * A typical home's gas use in a year, kWh: with the standing charge
   * scrapped, a year of it is spread over this much gas.
   */
  readonly typicalGasKWhPerYear: number;
  readonly petrolPencePerLitre: number;
}

/** What gas actually costs: per kWh burned, and per day of supply. */
export interface GasUnitPrices {
  readonly pencePerKWh: number;
  readonly standingChargePencePerDay: number;
}

/**
 * The gas prices a home pays. With the standing charge scrapped, a year of
 * it is spread over a typical home's gas use and added to every kWh instead:
 * today's 29.65p a day, about £108 a year, adds about 1.14p/kWh. A home that
 * burns less than a typical one then pays less, one that burns more pays
 * more, and a supply kept for cooking pays only for the gas it cooks with.
 */
export function gasUnitPrices(prices: FuelPrices): GasUnitPrices {
  if (!prices.scrapGasStandingCharge)
    return {
      pencePerKWh: prices.gasPencePerKWh,
      standingChargePencePerDay: prices.gasStandingChargePencePerDay,
    };
  return {
    pencePerKWh:
      prices.gasPencePerKWh +
      (prices.gasStandingChargePencePerDay * 365) / prices.typicalGasKWhPerYear,
    standingChargePencePerDay: 0,
  };
}

export interface FuelCarbon {
  /** Emissions per kWh of gas burned, kgCO2e. */
  readonly gasKgPerKWh: number;
  /** Emissions per litre of petrol burned, kgCO2e. */
  readonly petrolKgPerLitre: number;
}

export interface FossilParams {
  readonly boiler: BoilerParams;
  readonly car: PetrolCarParams;
  readonly prices: FuelPrices;
  readonly carbon: FuelCarbon;
}

/** A year of gas or petrol use, cost in pence and carbon in kgCO2e. */
export interface FuelUse {
  /** kWh of gas, or litres of petrol. */
  readonly amount: number;
  /**
   * The same amount month by month, January first: twelve entries that add up
   * to amount. Kept so the cost can be worked out again at other prices
   * without a new run: see priceGas and pricePetrol.
   */
  readonly monthlyAmount: readonly number[];
  readonly costPence: number;
  readonly carbonKg: number;
  /** The same carbon month by month, January first: twelve entries that add up to carbonKg. */
  readonly monthlyCarbonKg: readonly number[];
  /** The same cost month by month, January first: twelve entries that add up to costPence. */
  readonly monthlyCostPence: readonly number[];
}

/** The gas a home burns, in its boiler and for cooking. */
export interface GasUse extends FuelUse {
  /** Heat the boiler delivered. */
  readonly heatDeliveredKWh: number;
  /** The part of monthlyAmount the boiler burned. The rest is cooking. */
  readonly monthlyBoilerKWh: readonly number[];
  /** Days in each month the home had a gas supply, so paid any standing charge. */
  readonly monthlyDays: readonly number[];
  /** The part of monthlyCostPence that is the standing charge, month by month. */
  readonly monthlyStandingChargePence: readonly number[];
}

/** What gas costs: kWh burned and days of supply, month by month, at these prices. */
export function priceGas(
  monthlyKWh: readonly number[],
  monthlyDays: readonly number[],
  fuelPrices: FuelPrices,
): Pick<GasUse, "costPence" | "monthlyCostPence" | "monthlyStandingChargePence"> {
  const prices = gasUnitPrices(fuelPrices);
  const monthlyStandingChargePence = monthlyDays.map(
    (days) => days * prices.standingChargePencePerDay,
  );
  const monthlyCostPence = monthlyKWh.map(
    (kWh, month) => kWh * prices.pencePerKWh + monthlyStandingChargePence[month]!,
  );
  return {
    costPence: monthlyCostPence.reduce((total, pence) => total + pence, 0),
    monthlyCostPence,
    monthlyStandingChargePence,
  };
}

/** What petrol costs: litres burned month by month, at these prices. */
export function pricePetrol(
  monthlyLitres: readonly number[],
  prices: FuelPrices,
): Pick<FuelUse, "costPence" | "monthlyCostPence"> {
  const monthlyCostPence = monthlyLitres.map((litres) => litres * prices.petrolPencePerLitre);
  return {
    costPence: monthlyCostPence.reduce((total, pence) => total + pence, 0),
    monthlyCostPence,
  };
}

/** What a home's gas costs and emits, from what its boiler and its cooker burn each month. */
export function gasUse(
  heatDeliveredKWh: number,
  monthlyBoilerKWh: readonly number[],
  monthlyCookingKWh: readonly number[],
  monthlyDays: readonly number[],
  fossil: Pick<FossilParams, "prices" | "carbon">,
): GasUse {
  const monthlyAmount = monthlyBoilerKWh.map((kWh, month) => kWh + monthlyCookingKWh[month]!);
  const amount = monthlyAmount.reduce((total, kWh) => total + kWh, 0);
  const { gasKgPerKWh } = fossil.carbon;
  return {
    heatDeliveredKWh,
    amount,
    monthlyAmount,
    monthlyBoilerKWh,
    monthlyDays,
    carbonKg: amount * gasKgPerKWh,
    monthlyCarbonKg: monthlyAmount.map((kWh) => kWh * gasKgPerKWh),
    ...priceGas(monthlyAmount, monthlyDays, fossil.prices),
  };
}

/** Gas a cooker burns each month: the same every day of the year. */
export function monthlyCookingGasKWh(
  cooking: CookingParams,
  cooker: Cooker,
  monthlyDays: readonly number[],
): number[] {
  return monthlyDays.map((days) => (cooking.energy[cooker].gasKWh * days) / 365);
}

/**
 * Heat the home and its hot water with a gas boiler for a year. The boiler
 * serves hot water first, then space heating with what output is left, as
 * the heat pump does, so the two meet the same demand. Today's cooker burns
 * gas too, unless it is all electric.
 */
export function gasHeating(
  applianceLoad: ApplianceLoadParams,
  building: BuildingParams,
  hotWater: HotWaterParams,
  fossil: FossilParams,
  conditions: Conditions,
): GasUse {
  const { boiler } = fossil;
  const home = new Building(building);
  // A boiler can store water hot enough to keep bacteria down, so its cylinder needs no
  // separate legionella cycle and the immersion heater stays off.
  const tank = new HotWaterTank({ ...hotWater, legionellaIntervalDays: 0 });
  // Energy used indoors ends up as heat, so it counts towards warming the home.
  const indoorGains = new ApplianceLoad(applianceLoad, conditions.year, conditions.steps)
    .gainsPerStepKWh;
  const maxStepKWh = boiler.maxOutputKW * STEP_HOURS;

  const months = monthOfStep(conditions.year);
  const monthlyHeatKWh = Array.from({ length: 12 }, () => 0);
  const monthlyDays = Array.from({ length: 12 }, () => 0);
  let heatDeliveredKWh = 0;
  let slot = 0;
  for (let step = 0; step < conditions.steps; step++) {
    const outdoorC = conditions.temperatureC[step]!;
    const gains = indoorGains[step]!;
    tank.draw(slot);
    const hotWaterHeat = tank.heatWantedKWh(maxStepKWh, step);
    const spaceHeat = Math.min(
      home.heatWantedKWh(slot, outdoorC, gains),
      maxStepKWh - hotWaterHeat,
    );
    tank.apply(hotWaterHeat);
    home.apply(spaceHeat, outdoorC, gains);
    heatDeliveredKWh += hotWaterHeat + spaceHeat;
    monthlyHeatKWh[months[step]!]! += hotWaterHeat + spaceHeat;
    if (slot === 0) monthlyDays[months[step]!]!++;
    if (++slot === STEPS_PER_DAY) slot = 0;
  }

  const { cooking } = applianceLoad;
  return gasUse(
    heatDeliveredKWh,
    monthlyHeatKWh.map((heatKWh) => heatKWh / boiler.efficiency),
    monthlyCookingGasKWh(cooking, cooking.today, monthlyDays),
    monthlyDays,
    fossil,
  );
}

/** Make every trip of the year in a petrol car. Amount is litres. */
export function petrolDriving(
  driving: VehicleUse,
  fossil: FossilParams,
  conditions: Conditions,
): FuelUse {
  const days = conditions.steps / STEPS_PER_DAY;
  const months = monthOfStep(conditions.year);
  const monthlyTrips = Array.from({ length: 12 }, () => 0);
  let trips = 0;
  for (let day = 0; day < days; day++) {
    if (!goesOut(driving.week, conditions.year, day)) continue;
    trips++;
    monthlyTrips[months[day * STEPS_PER_DAY]!]!++;
  }
  const litresPerTrip = (tripKm(driving, conditions.year) * fossil.car.litresPer100Km) / 100;
  const litres = trips * litresPerTrip;
  const monthlyLitres = monthlyTrips.map((count) => count * litresPerTrip);
  return {
    amount: litres,
    monthlyAmount: monthlyLitres,
    carbonKg: litres * fossil.carbon.petrolKgPerLitre,
    monthlyCarbonKg: monthlyLitres.map((amount) => amount * fossil.carbon.petrolKgPerLitre),
    ...pricePetrol(monthlyLitres, fossil.prices),
  };
}
