/**
 * Finding each setup's best battery size, and the search that gets there
 * without running every size.
 *
 * Each setup with a battery is tried at the smallest size first, then one
 * step larger each round. A larger battery saves a little more energy each
 * step, but less than the step before, while its price rises by the same
 * amount each step, so its net saving rises to one peak and then falls. The
 * carbon of making it rises evenly too, so its lifetime carbon falls to one
 * low point and then rises. A setup stops once two sizes in a row have done worse than its
 * best on both measures, or once it reaches the largest size. Most stop
 * after a few sizes, since the best are small.
 *
 * Costs and embodied carbon are worked out from the runs as they stand, so
 * they can change after a ranking without new runs. The best size is then picked from the sizes
 * tried; if that is the largest tried and larger ones were not, larger might
 * do better, and the curve says so.
 */
import type { Inputs } from "#src/inputs/inputs.ts";
import { batterySizes } from "#src/inputs/battery-sizes.ts";
import { type Variant, hasBattery, sized } from "./permutations.ts";
import type { RankedRow } from "./ranking.ts";

/** Sizes past the best, on both measures, before a setup stops growing. */
export const SIZES_PAST_BEST = 2;

/** One size tried, or none: the same setup without a battery. */
export interface SizePoint {
  /** Usable capacity, kWh; 0 without a battery. */
  readonly kWh: number;
  readonly row: RankedRow;
  readonly netSavingPounds: number;
  readonly paybackYears: number | null;
  /** Carbon over the years compared, in use and from making the devices, kgCO2e. */
  readonly lifetimeKg: number;
  /** The part of lifetimeKg from making the devices, replacements included, kgCO2e. */
  readonly embodiedKg: number;
}

/** How one setup fared at each battery size tried. */
export interface SizeCurve {
  readonly setupId: string;
  /** Each size tried, smallest first. */
  readonly points: readonly SizePoint[];
  /** The same devices without the battery, on the same tariff and strategy, when that was run. */
  readonly withoutBattery: SizePoint | null;
  /** The size with the highest net saving. */
  readonly bestForCost: SizePoint;
  /** The size with the least carbon over the years compared, making the devices included. */
  readonly bestForCarbon: SizePoint;
  /**
   * True when a best size is the largest tried but not the largest allowed:
   * the costs have changed since the run, and a larger size might do better.
   */
  readonly mayBeLarger: boolean;
  /** True when sizes up to the largest allowed were not all tried. */
  readonly stoppedEarly: boolean;
}

/** Which best a row is: the best value, the lowest carbon, or both at one size. */
export type SizeRole = "cost" | "carbon" | "both";

export interface RowSizing {
  readonly curve: SizeCurve;
  readonly role: SizeRole;
}

function point(row: RankedRow, kWh: number): SizePoint {
  return {
    kWh,
    row,
    netSavingPounds: row.lifetime?.netSavingPounds ?? 0,
    paybackYears: row.lifetime?.paybackYears ?? null,
    lifetimeKg: row.lifecycle?.lifetimeKg ?? 0,
    embodiedKg: row.lifecycle?.embodiedKg ?? 0,
  };
}

/** Index of the highest net saving and of the least carbon; the smaller size wins a tie. */
function bests(points: readonly SizePoint[]): { cost: number; carbon: number } {
  let cost = 0;
  let carbon = 0;
  points.forEach((entry, index) => {
    if (entry.netSavingPounds > points[cost]!.netSavingPounds) cost = index;
    if (entry.lifetimeKg < points[carbon]!.lifetimeKg) carbon = index;
  });
  return { cost, carbon };
}

/** The device set's key with the battery taken out: "solar+ac-battery/ev" → "solar/ev". */
function withoutBatteryKey(key: string): string {
  const [power, ...rest] = key.split("/");
  const left = power === "ac-battery" ? "none" : "solar";
  return [left, ...rest].join("/");
}

/**
 * Each battery setup's curve, from rows with their lifetime costs and carbon
 * worked out (see withLifetimeFigures), keyed by setup. Rows without a battery are left out, apart from
 * serving as each curve's point without one.
 */
export function sizeCurves(
  rows: readonly RankedRow[],
  inputs: Pick<Inputs, "batterySizing">,
): Map<string, SizeCurve> {
  const largest = batterySizes(inputs.batterySizing).at(-1)!;
  const grouped = new Map<string, SizePoint[]>();
  for (const row of rows) {
    const { variant } = row;
    if (!hasBattery(variant) || variant.batteryKWh === null) continue;
    const points = grouped.get(variant.setupId) ?? [];
    points.push(point(row, variant.batteryKWh));
    grouped.set(variant.setupId, points);
  }
  const curves = new Map<string, SizeCurve>();
  for (const [setupId, points] of grouped) {
    points.sort((a, b) => a.kWh - b.kWh);
    const { cost, carbon } = bests(points);
    const last = points.length - 1;
    const { variant } = points[0]!.row;
    const plain = rows.find(
      (row) =>
        row.variant.deviceSet.key === withoutBatteryKey(variant.deviceSet.key) &&
        row.variant.tariff === variant.tariff &&
        (row.variant.strategy === variant.strategy || row.variant.strategy === null),
    );
    curves.set(setupId, {
      setupId,
      points,
      withoutBattery: plain === undefined ? null : point(plain, 0),
      bestForCost: points[cost]!,
      bestForCarbon: points[carbon]!,
      mayBeLarger: (cost === last || carbon === last) && points[last]!.kWh < largest,
      stoppedEarly: points[last]!.kWh < largest,
    });
  }
  return curves;
}

/** True while a setup might still do better larger: it has not gone far enough past both bests. */
export function stillGrowing(points: readonly SizePoint[], sizes: number): boolean {
  if (points.length >= sizes) return false;
  const { cost, carbon } = bests(points);
  const last = points.length - 1;
  return last - cost < SIZES_PAST_BEST || last - carbon < SIZES_PAST_BEST;
}

/**
 * The next round of a ranking: each battery setup still growing, one size
 * larger than its largest so far. Empty when the search is over. Rows are the
 * ranking so far, measured against the baseline, with lifetime costs and carbon.
 */
export function nextSizes(
  rows: readonly RankedRow[],
  inputs: Pick<Inputs, "batterySizing">,
): Variant[] {
  const sizes = batterySizes(inputs.batterySizing);
  const next: Variant[] = [];
  for (const curve of sizeCurves(rows, inputs).values()) {
    if (!stillGrowing(curve.points, sizes.length)) continue;
    next.push(sized(curve.points[0]!.row.variant, sizes[curve.points.length]!));
  }
  return next;
}

/**
 * The rows to rank: every setup without a battery as it is, and each with
 * one at its best-value size and, when that is not the same, its
 * lowest-carbon size, each carrying the curve for its charts. Sizes in
 * between are left out. The best sizes are found from `searched`, every size
 * tried in the search's years of weather; each is then shown from `full`,
 * its run in every year, when there is one there. There may not be when the
 * costs have changed since the ranking ran and moved a best size: that size
 * is then shown from the search's years alone. Rows need their lifetime
 * costs and carbon worked out first.
 */
export function withBatterySizes(
  searched: readonly RankedRow[],
  inputs: Pick<Inputs, "batterySizing">,
  full: readonly RankedRow[] = searched,
): RankedRow[] {
  const byId = new Map(full.map((row) => [row.variant.id, row]));
  const shown: RankedRow[] = full.filter((row) => !hasBattery(row.variant));
  for (const curve of sizeCurves(searched, inputs).values()) {
    const { bestForCost, bestForCarbon } = curve;
    const same = bestForCost.kWh === bestForCarbon.kWh;
    const rowOf = (best: SizePoint) => byId.get(best.row.variant.id) ?? best.row;
    shown.push({ ...rowOf(bestForCost), sizing: { curve, role: same ? "both" : "cost" } });
    if (!same) shown.push({ ...rowOf(bestForCarbon), sizing: { curve, role: "carbon" } });
  }
  return shown;
}
