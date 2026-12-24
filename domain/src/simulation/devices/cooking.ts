/**
 * What a home cooks on. The oven and hob can each run on electricity or gas;
 * the three common pairings are modelled, and a gas oven with an electric hob
 * is not.
 */
export type Cooker =
  /** An electric oven and an electric hob. */
  | "electric"
  /** An electric oven and a gas hob. */
  | "mixed"
  /** A gas oven and a gas hob. */
  | "gas";

export const COOKERS: readonly Cooker[] = ["electric", "mixed", "gas"];

/** Energy a cooker uses in a year, kWh. */
export interface CookerEnergy {
  readonly electricKWh: number;
  /** As billed, burned at the hob and in the oven. */
  readonly gasKWh: number;
}

export interface CookingParams {
  /** What the home cooks on today, and so in the baseline. */
  readonly today: Cooker;
  /** What each cooker uses in a year to cook the same meals. */
  readonly energy: Readonly<Record<Cooker, CookerEnergy>>;
  /**
   * Relative power in each hour of a weekday, 24 values from 00:00. Only the
   * shape matters, as the year is scaled to the energy above.
   */
  readonly weekdayHourly: readonly number[];
  /** The same for a weekend day. */
  readonly weekendHourly: readonly number[];
  /**
   * The share of the electricity in the appliance load's half-hourly shape
   * that is cooking, 0 to 1. It is taken out of the shape, so that cooking is
   * not counted twice.
   */
  readonly shareOfLoadShape: number;
}

/** Which parts of a cooker burn gas, and so are replaced when it switches to electric cooking. */
export function gasParts(cooker: Cooker): { readonly hob: boolean; readonly oven: boolean } {
  return { hob: cooker !== "electric", oven: cooker === "gas" };
}

/** What the home cooks on: today's cooker, or an electric one once it has switched. */
export function cookerFor(cooking: CookingParams, electricCooking = false): Cooker {
  return electricCooking ? "electric" : cooking.today;
}
